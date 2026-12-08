import "server-only";
import { COHORT, startLabel } from "./cohort";
import { db } from "./db";
import { appUrl } from "./env";
import {
  addToChannel,
  cohortChannelName,
  communityChannelName,
  ensureChannel,
  lookupUserByEmail,
  removeFromChannel,
  slackConfigured,
  slackStatus,
  SlackError,
} from "./slack";

// Slack side of member onboarding (#31). Runs after payment (pay-first, option B in the issue).
// Every function records what happened in cohort.application_events and never throws, so a Slack
// outage can't break payment or the welcome email. The team sees failures in /admin/applications.

type Member = { id: string; email: string };

async function logEvent(applicationId: string, action: string, actor: string, detail: Record<string, unknown>) {
  try {
    await db()`
      insert into cohort.application_events (application_id, action, actor, detail)
      values (${applicationId}, ${action}, ${actor}, ${db().json(detail as never)})`;
  } catch (err) {
    console.error(`[slack] could not log ${action} for ${applicationId}`, err);
  }
}

function errorText(err: unknown): string {
  return err instanceof SlackError ? err.message : err instanceof Error ? err.message : String(err);
}

/** Creates (or finds) the community channel and this cohort's channel, and stores their ids. Idempotent. */
export async function setupSlackChannels(): Promise<{ community: string; cohort: string; created: string[] }> {
  const community = communityChannelName();
  const cohort = cohortChannelName(COHORT.id);
  const c1 = await ensureChannel(community, {
    topic: "AIPE Labs members and alumni: announcements, wins, help.",
    welcome: "Welcome to the AIPE Labs community. Every member and alum is here. Cohort chat happens in each cohort's own channel.",
  });
  const c2 = await ensureChannel(cohort, {
    topic: `${COHORT.name}: ${COHORT.courseDays}-day build sprint, starting ${startLabel()}. Courses: ${appUrl()}/learn`,
    welcome: [
      `Welcome to ${COHORT.name}. Starts ${startLabel()}.`,
      `1. Log in to your courses: ${appUrl()}/learn`,
      `2. Post one line here: what you'll demo on day ${COHORT.courseDays}.`,
      "3. Ask for help in this channel, not in DMs, so everyone learns from the answer.",
    ].join("\n"),
  });
  await db()`
    insert into cohort.slack_channels (name, kind, cohort, channel_id) values
      (${community}, 'community', null, ${c1.id}),
      (${cohort}, 'cohort', ${COHORT.id}, ${c2.id})
    on conflict (name) do update set channel_id = excluded.channel_id`;
  return { community: c1.id, cohort: c2.id, created: [c1.created && community, c2.created && cohort].filter(Boolean) as string[] };
}

export type SlackChannelRow = { name: string; kind: string; cohort: string | null; channel_id: string };

export async function storedSlackChannels(): Promise<SlackChannelRow[]> {
  return (await db()`select name, kind, cohort, channel_id from cohort.slack_channels order by kind, name`) as never;
}

async function channelIds(): Promise<{ community: string; cohort: string }> {
  const rows = await storedSlackChannels();
  const community = rows.find((r) => r.name === communityChannelName())?.channel_id;
  const cohort = rows.find((r) => r.name === cohortChannelName(COHORT.id))?.channel_id;
  if (community && cohort) return { community, cohort };
  const made = await setupSlackChannels();
  return { community: made.community, cohort: made.cohort };
}

export type SlackResult = { ok: true; state: "added" | "pending" | "skipped" } | { ok: false; error: string };

/**
 * Adds a paid member to the community and cohort channels. If their email isn't in the workspace
 * yet, records them as pending: the welcome email carries the workspace invite link, and the
 * team_join event (or "Sync Slack" in admin) adds them once they join.
 */
export async function addMemberToSlack(member: Member, actor = "system", knownUserId?: string): Promise<SlackResult> {
  if (!slackConfigured()) return { ok: true, state: "skipped" };
  try {
    const userId = knownUserId ?? (await lookupUserByEmail(member.email));
    if (!userId) {
      await logEvent(member.id, "slack_pending", actor, { email: member.email });
      return { ok: true, state: "pending" };
    }
    const ch = await channelIds();
    const community = await addToChannel(ch.community, userId);
    const cohort = await addToChannel(ch.cohort, userId);
    await logEvent(member.id, "slack_added", actor, { user_id: userId, community, cohort });
    return { ok: true, state: "added" };
  } catch (err) {
    const error = errorText(err);
    await logEvent(member.id, "slack_failed", actor, { error });
    return { ok: false, error };
  }
}

/** Removes a member from the cohort channel (refund). They stay in the workspace; the community channel is left alone. */
export async function removeMemberFromSlack(member: Member, actor: string): Promise<SlackResult> {
  if (!slackConfigured()) return { ok: true, state: "skipped" };
  try {
    const events = await db()`select action, created_at, detail from cohort.application_events where application_id = ${member.id}`;
    const userId = slackStatus(events as never).userId ?? (await lookupUserByEmail(member.email));
    if (!userId) return { ok: true, state: "skipped" };
    const ch = await channelIds();
    const result = await removeFromChannel(ch.cohort, userId);
    await logEvent(member.id, "slack_removed", actor, { user_id: userId, cohort: result });
    return { ok: true, state: "skipped" };
  } catch (err) {
    const error = errorText(err);
    await logEvent(member.id, "slack_failed", actor, { error, step: "remove" });
    return { ok: false, error };
  }
}

async function paidMembers(email?: string): Promise<(Member & { events: never[] })[]> {
  return (await db()`
    select a.id, a.email,
      coalesce((select json_agg(json_build_object('action', e.action, 'created_at', e.created_at, 'detail', e.detail))
                from cohort.application_events e where e.application_id = a.id and e.action like 'slack_%'), '[]') as events
    from cohort.applications a
    where a.cohort = ${COHORT.id} and a.status = 'paid' ${email ? db()`and a.email = ${email}` : db()``}`) as never;
}

/** Slack team_join event: a person just joined the workspace. If they're a paid member, add them now. */
export async function handleTeamJoin(email: string | undefined, userId: string): Promise<"added" | "not_a_member" | "failed"> {
  if (!email) return "not_a_member";
  const [member] = await paidMembers(email.trim().toLowerCase());
  if (!member) return "not_a_member";
  const r = await addMemberToSlack(member, "slack", userId);
  return r.ok ? "added" : "failed";
}

/** Admin "Sync Slack": retries every paid member who isn't in the channels yet. */
export async function syncSlackMembers(actor: string): Promise<{ added: number; pending: number; failed: number }> {
  const counts = { added: 0, pending: 0, failed: 0 };
  for (const m of await paidMembers()) {
    if (slackStatus(m.events).state === "added") continue;
    const r = await addMemberToSlack(m, actor);
    if (!r.ok) counts.failed++;
    else if (r.state === "added") counts.added++;
    else if (r.state === "pending") counts.pending++;
  }
  return counts;
}

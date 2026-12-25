import "server-only";
import { COHORT } from "./cohort";
import { db } from "./db";
import { cohortNumber, describeSlackError, getChannelById, slackChannelUrl, slackConfigured } from "./slack";
import { runSlackOffboarding, runSlackOnboarding, type FlowDeps, type FlowResult, type SlackMember, type SlackPatch, type SlackStep } from "./slack-flow";

// Slack side of member onboarding (#31), wired to Postgres. Pay-first: runs after payment is verified
// (fulfillPayment), after the welcome email, so a Slack outage can't block payment, the LMS account or
// the email. Per-member state lives on cohort.applications (slack_* columns, migration 007); every
// attempt is also logged in cohort.application_events. The team sees and retries it in /admin/applications.

const MEMBER_COLS = ["id", "email", "status", "slack_user_id", "slack_invite_status", "slack_cohort_status"] as const;
type MemberRow = SlackMember & { status: string };

async function logEvent(applicationId: string, action: string, actor: string, detail: Record<string, unknown>) {
  await db()`
    insert into cohort.application_events (application_id, action, actor, detail)
    values (${applicationId}, ${action}, ${actor}, ${db().json(detail as never)})`;
}

// ---------- Channels ----------
// The private cohort channel is created by the team's Slack workflow (one per cohort), not by the app.
// Its id goes in SLACK_COHORT_CHANNEL_ID and the bot is invited to it. The general and Q&A channels are
// public and auto-join in Slack, so the app never touches them.

/** The cohort channel id, or a readable error the admin can act on. */
async function channelIds(): Promise<{ cohort: string }> {
  const cohort = process.env.SLACK_COHORT_CHANNEL_ID?.trim();
  if (!cohort) {
    throw new Error(`SLACK_COHORT_CHANNEL_ID isn't set. Create the private channel for ${COHORT.name} with the Slack workflow, invite the bot to it, and put its id in SLACK_COHORT_CHANNEL_ID.`);
  }
  return { cohort };
}

export type ChannelOverview = {
  label: string;
  name: string;
  channelId: string | null;
  url: string | null;
  members: number | null;
  status: "ok" | "not_configured" | "error";
  error: string | null;
};

/** Admin "Cohort setup": the cohort channel, whether the bot can see it, and its live member count. */
export async function channelOverview(): Promise<ChannelOverview> {
  const id = process.env.SLACK_COHORT_CHANNEL_ID?.trim() || null;
  const base = { label: `Cohort ${cohortNumber(COHORT.id)} (private)`, name: id ?? "–", channelId: id, url: id ? slackChannelUrl(id) : null };
  if (!id) return { ...base, members: null, status: "not_configured", error: null };
  if (!slackConfigured()) return { ...base, members: null, status: "ok", error: null };
  try {
    const c = await getChannelById(id, { retryDelaysMs: [] });
    return { ...base, name: c.name, members: c.num_members ?? null, status: c.is_archived ? "error" : c.is_member === false ? "error" : "ok", error: c.is_archived ? "Archived" : c.is_member === false ? "The bot isn't in this channel. Run /invite @<bot> in it." : null };
  } catch (err) {
    return { ...base, members: null, status: "error", error: describeSlackError(err) };
  }
}

// ---------- Members ----------

function depsFor(id: string, actor: string): FlowDeps {
  const adminToken = process.env.SLACK_ADMIN_TOKEN;
  const teamId = process.env.SLACK_TEAM_ID;
  return {
    channels: channelIds,
    save: async (patch: SlackPatch) => {
      await db()`update cohort.applications set ${db()(patch as never, Object.keys(patch) as never)}, slack_last_attempt_at = now() where id = ${id}`;
    },
    log: (action, detail) => logEvent(id, action, actor, detail),
    inviteLink: process.env.SLACK_INVITE_URL,
    admin: adminToken && teamId ? { token: adminToken, teamId } : undefined,
  };
}

async function loadMember(where: { id?: string; email?: string }): Promise<MemberRow | undefined> {
  const [m] = (await db()`
    select ${db()(MEMBER_COLS as never)} from cohort.applications
    where cohort = ${COHORT.id} and ${where.id ? db()`id = ${where.id}` : db()`email = ${where.email ?? ""}`}`) as unknown as MemberRow[];
  return m;
}

export type SlackResult = FlowResult | { ok: true; status: "skipped" };

/**
 * Onboards a paid member into Slack (see runSlackOnboarding). Only paid members: an unpaid applicant
 * is never invited to a cohort channel. Without SLACK_BOT_TOKEN it does nothing (the welcome email
 * still carries the invite link).
 */
export async function inviteToSlack(
  application: { id: string },
  opts: { actor?: string; steps?: SlackStep[]; knownUserId?: string } = {},
): Promise<SlackResult> {
  if (!slackConfigured()) return { ok: true, status: "skipped" };
  const m = await loadMember({ id: application.id });
  if (!m || m.status !== "paid") return { ok: false, status: "failed", error: "Only paid members are added to Slack." };
  return runSlackOnboarding(m, depsFor(m.id, opts.actor ?? "system"), opts);
}

/** Removes a refunded or revoked member from the cohort channel (community channel kept). */
export async function removeMemberFromSlack(application: { id: string }, actor: string): Promise<SlackResult | { ok: true; status: string }> {
  if (!slackConfigured()) return { ok: true, status: "skipped" };
  const m = await loadMember({ id: application.id });
  if (!m) return { ok: false, status: "failed", error: "Application not found." };
  return runSlackOffboarding(m, depsFor(m.id, actor));
}

/**
 * Slack team_join event: someone just joined the workspace. A paid member is added to the channels
 * now. A member refunded after an API invite (which pre-adds channels) is taken out of the cohort channel.
 */
export async function handleTeamJoin(email: string | undefined, userId: string): Promise<"added" | "removed" | "not_a_member" | "failed"> {
  if (!email) return "not_a_member";
  const m = await loadMember({ email: email.trim().toLowerCase() });
  if (!m) return "not_a_member";
  if (m.status === "paid") return (await inviteToSlack(m, { actor: "slack", knownUserId: userId })).ok ? "added" : "failed";
  if (m.status === "refunded") return (await runSlackOffboarding({ ...m, slack_user_id: userId }, depsFor(m.id, "slack"))).ok ? "removed" : "failed";
  return "not_a_member";
}

/** Admin "Sync Slack": retries every paid member who isn't fully in Slack yet. */
export async function syncSlackMembers(actor: string): Promise<{ joined: number; pending: number; invited: number; failed: number }> {
  const counts = { joined: 0, pending: 0, invited: 0, failed: 0 };
  const rows = (await db()`
    select id from cohort.applications
    where cohort = ${COHORT.id} and status = 'paid' and coalesce(slack_invite_status, '') <> 'joined'`) as unknown as { id: string }[];
  for (const r of rows) {
    const res = await inviteToSlack(r, { actor });
    if (res.status === "skipped") continue;
    counts[res.status]++;
  }
  return counts;
}

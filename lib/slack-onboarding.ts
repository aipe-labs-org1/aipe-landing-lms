import "server-only";
import { COHORT, startLabel } from "./cohort";
import { db } from "./db";
import { appUrl } from "./env";
import {
  cohortChannelName,
  cohortNumber,
  createCohortChannel,
  createCommunityChannel,
  describeSlackError,
  getChannelById,
  slackChannelUrl,
  slackConfigured,
} from "./slack";
import { runSlackOffboarding, runSlackOnboarding, type FlowDeps, type FlowResult, type SlackMember, type SlackPatch, type SlackStep } from "./slack-flow";

// Slack side of member onboarding (#31), wired to Postgres. Pay-first: runs after payment is verified
// (fulfillPayment), after the welcome email, so a Slack outage can't block payment, the LMS account or
// the email. Per-member state lives on cohort.applications (slack_* columns, migration 007); every
// attempt is also logged in cohort.application_events. The team sees and retries it in /admin/applications.

const MEMBER_COLS = ["id", "email", "status", "slack_user_id", "slack_invite_status", "slack_community_status", "slack_cohort_status"] as const;
type MemberRow = SlackMember & { status: string };

async function logEvent(applicationId: string, action: string, actor: string, detail: Record<string, unknown>) {
  await db()`
    insert into cohort.application_events (application_id, action, actor, detail)
    values (${applicationId}, ${action}, ${actor}, ${db().json(detail as never)})`;
}

// ---------- Channels ----------

const COMMUNITY_SETUP = {
  topic: "AIPE Labs members and alumni: announcements, wins, help.",
  welcome: [
    "Welcome to the AIPE Labs community. Every member and alum is here; each cohort also has its own channel.",
    "Guidelines: be kind, share what you ship, ask in public channels so everyone learns, no spam or cold DMs.",
  ].join("\n"),
};

function cohortSetup() {
  return {
    topic: `${COHORT.name}: ${COHORT.courseDays}-day build sprint, starting ${startLabel()}. Courses: ${appUrl()}/learn`,
    welcome: [
      `Welcome to ${COHORT.name} of AIPE Labs. Kickoff: ${startLabel()} (time and call link are pinned here before Day 1).`,
      `1. Log in to your courses: ${appUrl()}/learn`,
      `2. Post one line here: what you'll demo on day ${COHORT.courseDays}.`,
      "3. Post what you shipped each day, and ask for help here rather than in DMs, so everyone learns from the answer.",
      "Guidelines: be kind, be specific about what's blocking you, no spam or self-promotion outside your demo.",
    ].join("\n"),
  };
}

/**
 * Creates or finds the community channel (SLACK_COMMUNITY_CHANNEL_ID if set) and this cohort's
 * #aipelabs-cohort-NN, and stores their ids. Idempotent: the admin "Create / repair channels" button
 * and the first payment both call it.
 */
export async function setupSlackChannels(): Promise<{ community: string; cohort: string; created: string[] }> {
  const c1 = await createCommunityChannel(COMMUNITY_SETUP);
  const c2 = await createCohortChannel(cohortNumber(COHORT.id), cohortSetup());
  await db().begin(async (tx) => {
    // One community row, whatever its name.
    await tx`delete from cohort.slack_channels where kind = 'community' and name <> ${c1.name}`;
    await tx`
      insert into cohort.slack_channels (name, kind, cohort, channel_id) values
        (${c1.name}, 'community', null, ${c1.id}),
        (${c2.name}, 'cohort', ${COHORT.id}, ${c2.id})
      on conflict (name) do update set channel_id = excluded.channel_id, kind = excluded.kind, cohort = excluded.cohort`;
  });
  return { community: c1.id, cohort: c2.id, created: [c1, c2].filter((c) => c.created).map((c) => c.name) };
}

export type SlackChannelRow = { name: string; kind: string; cohort: string | null; channel_id: string };

export async function storedSlackChannels(): Promise<SlackChannelRow[]> {
  return (await db()`select name, kind, cohort, channel_id from cohort.slack_channels order by kind, name`) as never;
}

/** Channel ids for this cohort; creates the channels the first time they're needed. */
async function channelIds(): Promise<{ community: string; cohort: string }> {
  const rows = await storedSlackChannels();
  const community = process.env.SLACK_COMMUNITY_CHANNEL_ID || rows.find((r) => r.kind === "community")?.channel_id;
  const cohort = rows.find((r) => r.kind === "cohort" && r.cohort === COHORT.id)?.channel_id;
  if (community && cohort) return { community, cohort };
  const made = await setupSlackChannels();
  return { community: made.community, cohort: made.cohort };
}

export type ChannelOverview = {
  kind: "community" | "cohort";
  label: string;
  name: string;
  channelId: string | null;
  url: string | null;
  members: number | null;
  status: "ok" | "not_created" | "error";
  error: string | null;
};

/** Admin "Cohort setup": both channels, whether they exist, and live member counts. */
export async function channelOverview(): Promise<ChannelOverview[]> {
  const rows = await storedSlackChannels().catch(() => []);
  const want = [
    { kind: "community" as const, label: "All cohorts", row: rows.find((r) => r.kind === "community"), name: process.env.SLACK_COMMUNITY_CHANNEL || "aipelabs-community" },
    { kind: "cohort" as const, label: `Cohort ${cohortNumber(COHORT.id)}`, row: rows.find((r) => r.kind === "cohort" && r.cohort === COHORT.id), name: cohortChannelName(COHORT.id) },
  ];
  return Promise.all(
    want.map(async (w): Promise<ChannelOverview> => {
      const id = (w.kind === "community" && process.env.SLACK_COMMUNITY_CHANNEL_ID) || w.row?.channel_id || null;
      const base = { kind: w.kind, label: w.label, name: w.row?.name ?? w.name, channelId: id, url: id ? slackChannelUrl(id) : null };
      if (!id) return { ...base, members: null, status: "not_created", error: null };
      if (!slackConfigured()) return { ...base, members: null, status: "ok", error: null };
      try {
        const c = await getChannelById(id, { retryDelaysMs: [] });
        return { ...base, name: c.name, members: c.num_members ?? null, status: c.is_archived ? "error" : "ok", error: c.is_archived ? "Archived" : null };
      } catch (err) {
        return { ...base, members: null, status: "error", error: describeSlackError(err) };
      }
    }),
  );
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

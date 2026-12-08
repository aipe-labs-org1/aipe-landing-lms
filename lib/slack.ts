import { createHmac, timingSafeEqual } from "node:crypto";

// Slack Web API helpers for member onboarding (#31). Plain fetch, no SDK, no DB, so it can be unit
// tested with a mocked fetch. Everything here is safe to call twice: channels are looked up by name
// before they're created, and "already in channel" counts as success.
//
// Bot token scopes (Slack app → OAuth & Permissions):
//   channels:read, channels:manage, channels:join, channels:write.invites, channels:write.topic,
//   chat:write, pins:write, users:read, users:read.email
// Event subscription (for members who join the workspace after paying): team_join.

export const COMMUNITY_CHANNEL_DEFAULT = "aipelabs-community";

/** "cohort-1" → "aipelabs-cohort-01", "cohort-12" → "aipelabs-cohort-12". */
export function cohortChannelName(cohortId: string): string {
  const m = /(\d+)$/.exec(cohortId);
  if (!m) throw new Error(`Cohort id "${cohortId}" has no number`);
  return `aipelabs-cohort-${m[1].padStart(2, "0")}`;
}

export function communityChannelName(): string {
  return (process.env.SLACK_COMMUNITY_CHANNEL || COMMUNITY_CHANNEL_DEFAULT).replace(/^#/, "");
}

export class SlackError extends Error {
  method: string;
  code: string;
  constructor(method: string, code: string) {
    super(`Slack ${method}: ${code}`);
    this.method = method;
    this.code = code;
  }
}

type SlackOpts = { token?: string; fetchImpl?: typeof fetch };

export function slackConfigured(): boolean {
  return !!process.env.SLACK_BOT_TOKEN;
}

export async function slackApi<T = Record<string, unknown>>(method: string, body: Record<string, unknown>, opts: SlackOpts = {}): Promise<T> {
  const token = opts.token ?? process.env.SLACK_BOT_TOKEN;
  if (!token) throw new SlackError(method, "SLACK_BOT_TOKEN is not set");
  const res = await (opts.fetchImpl ?? fetch)(`https://slack.com/api/${method}`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json; charset=utf-8" },
    body: JSON.stringify(body),
  });
  if (res.status === 429) throw new SlackError(method, "ratelimited");
  const json = (await res.json()) as { ok: boolean; error?: string } & T;
  if (!json.ok) throw new SlackError(method, json.error ?? `http_${res.status}`);
  return json;
}

type Channel = { id: string; name: string; is_member?: boolean; is_archived?: boolean };

export async function findChannelByName(name: string, opts: SlackOpts = {}): Promise<Channel | null> {
  let cursor = "";
  for (let page = 0; page < 50; page++) {
    const r = await slackApi<{ channels: Channel[]; response_metadata?: { next_cursor?: string } }>(
      "conversations.list",
      { types: "public_channel", exclude_archived: true, limit: 1000, ...(cursor ? { cursor } : {}) },
      opts,
    );
    const hit = r.channels.find((c) => c.name === name);
    if (hit) return hit;
    cursor = r.response_metadata?.next_cursor ?? "";
    if (!cursor) return null;
  }
  return null;
}

/**
 * Finds the public channel by name, or creates it. The bot joins it if it isn't a member yet
 * (it must be a member to invite people). On creation, sets the topic and posts and pins the welcome.
 */
export async function ensureChannel(
  name: string,
  setup: { topic?: string; welcome?: string } = {},
  opts: SlackOpts = {},
): Promise<{ id: string; created: boolean }> {
  const existing = await findChannelByName(name, opts);
  if (existing) {
    if (existing.is_member === false) await slackApi("conversations.join", { channel: existing.id }, opts);
    return { id: existing.id, created: false };
  }
  let id: string;
  try {
    const r = await slackApi<{ channel: Channel }>("conversations.create", { name, is_private: false }, opts);
    id = r.channel.id;
  } catch (err) {
    // Lost a race with another request, or list missed it: look it up again.
    if (err instanceof SlackError && err.code === "name_taken") {
      const again = await findChannelByName(name, opts);
      if (again) return { id: again.id, created: false };
    }
    throw err;
  }
  if (setup.topic) await slackApi("conversations.setTopic", { channel: id, topic: setup.topic }, opts);
  if (setup.welcome) {
    const msg = await slackApi<{ ts: string }>("chat.postMessage", { channel: id, text: setup.welcome }, opts);
    await slackApi("pins.add", { channel: id, timestamp: msg.ts }, opts).catch(() => {}); // pin is nice-to-have
  }
  return { id, created: true };
}

/** Slack user id for an email, or null if that email isn't in the workspace yet. */
export async function lookupUserByEmail(email: string, opts: SlackOpts = {}): Promise<string | null> {
  try {
    const r = await slackApi<{ user: { id: string } }>("users.lookupByEmail", { email }, opts);
    return r.user.id;
  } catch (err) {
    if (err instanceof SlackError && err.code === "users_not_found") return null;
    throw err;
  }
}

export async function addToChannel(channel: string, user: string, opts: SlackOpts = {}): Promise<"added" | "already"> {
  try {
    await slackApi("conversations.invite", { channel, users: user }, opts);
    return "added";
  } catch (err) {
    if (err instanceof SlackError && err.code === "already_in_channel") return "already";
    throw err;
  }
}

export async function removeFromChannel(channel: string, user: string, opts: SlackOpts = {}): Promise<"removed" | "not_there"> {
  try {
    await slackApi("conversations.kick", { channel, user }, opts);
    return "removed";
  } catch (err) {
    if (err instanceof SlackError && err.code === "not_in_channel") return "not_there";
    throw err;
  }
}

// ---------- Events API signature ----------

const TOLERANCE_SECONDS = 5 * 60;

/** Verifies X-Slack-Signature: "v0=" + HMAC-SHA256(signing secret, "v0:<timestamp>:<raw body>"). */
export function verifySlackSignature(
  rawBody: string,
  headers: { timestamp: string | null; signature: string | null },
  secret = process.env.SLACK_SIGNING_SECRET,
  nowMs = Date.now(),
): boolean {
  const { timestamp, signature } = headers;
  if (!secret || !timestamp || !signature) return false;
  const ts = Number(timestamp);
  if (!Number.isFinite(ts) || Math.abs(nowMs / 1000 - ts) > TOLERANCE_SECONDS) return false;
  const expected = "v0=" + createHmac("sha256", secret).update(`v0:${timestamp}:${rawBody}`).digest("hex");
  const a = Buffer.from(expected);
  const b = Buffer.from(signature);
  return a.length === b.length && timingSafeEqual(a, b);
}

// ---------- Per-member status, from the application's event log ----------

export type SlackState = "none" | "added" | "pending" | "failed" | "removed";
export type SlackStatus = { state: SlackState; at: Date | null; userId: string | null; error: string | null };
type Ev = { action: string; created_at: Date | string; detail?: Record<string, unknown> | null };

const STATE_BY_ACTION: Record<string, SlackState> = {
  slack_added: "added",
  slack_pending: "pending",
  slack_failed: "failed",
  slack_removed: "removed",
};

/**
 * Latest Slack onboarding state for an application.
 * added: in the community and cohort channels. pending: paid, but their email isn't in the Slack
 * workspace yet (they got the invite link; the team_join event or a sync adds them later).
 */
export function slackStatus(events: Ev[]): SlackStatus {
  let latest: Ev | null = null;
  for (const e of events) {
    if (!(e.action in STATE_BY_ACTION)) continue;
    if (!latest || new Date(e.created_at).getTime() >= new Date(latest.created_at).getTime()) latest = e;
  }
  if (!latest) return { state: "none", at: null, userId: null, error: null };
  return {
    state: STATE_BY_ACTION[latest.action],
    at: new Date(latest.created_at),
    userId: (latest.detail?.user_id as string) ?? null,
    error: (latest.detail?.error as string) ?? null,
  };
}

/** Opens the channel in Slack (works for any workspace the viewer is signed in to). */
export function slackChannelUrl(channelId: string): string {
  const team = process.env.SLACK_TEAM_ID;
  return team ? `https://app.slack.com/client/${team}/${channelId}` : `https://slack.com/app_redirect?channel=${channelId}`;
}

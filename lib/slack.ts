import { createHmac, timingSafeEqual } from "node:crypto";

// Slack Web API service for member onboarding (#31). Plain fetch, no SDK and no database, so every
// function can be unit tested with a mocked fetch. Everything here is safe to call twice: channels are
// looked up before they're created, and "already in channel" / "not in channel" count as success.
//
// Bot token scopes (Slack app → OAuth & Permissions):
//   channels:read, channels:manage, channels:join, channels:write.invites, channels:write.topic,
//   chat:write, pins:write, users:read, users:read.email
//   (+ groups:read, groups:write, groups:write.invites if SLACK_COMMUNITY_CHANNEL_ID is a private channel)
// Event subscription (members who join the workspace after paying): team_join.
// Optional, Enterprise Grid only: SLACK_ADMIN_TOKEN (user token, admin.users:write) for admin.users.invite.

export const COMMUNITY_CHANNEL_DEFAULT = "aipelabs-community";

/** 1 → "aipelabs-cohort-01", "cohort-12" → "aipelabs-cohort-12". */
export function cohortChannelName(cohort: number | string): string {
  const n = typeof cohort === "number" ? cohort : Number(/(\d+)$/.exec(cohort)?.[1]);
  if (!Number.isInteger(n) || n < 1) throw new Error(`Cohort "${cohort}" has no number`);
  return `aipelabs-cohort-${String(n).padStart(2, "0")}`;
}

/** "cohort-3" → 3. */
export function cohortNumber(cohortId: string): number {
  const n = Number(/(\d+)$/.exec(cohortId)?.[1]);
  if (!Number.isInteger(n) || n < 1) throw new Error(`Cohort id "${cohortId}" has no number`);
  return n;
}

export function communityChannelName(): string {
  return (process.env.SLACK_COMMUNITY_CHANNEL || COMMUNITY_CHANNEL_DEFAULT).replace(/^#/, "");
}

export class SlackError extends Error {
  method: string;
  code: string;
  needed?: string;
  constructor(method: string, code: string, needed?: string) {
    super(`Slack ${method}: ${code}${needed ? ` (needs ${needed})` : ""}`);
    this.method = method;
    this.code = code;
    this.needed = needed;
  }
}

const HINTS: Record<string, string> = {
  not_authed: "SLACK_BOT_TOKEN is missing.",
  invalid_auth: "SLACK_BOT_TOKEN is invalid or was revoked. Reinstall the Slack app and update the token in Vercel.",
  token_revoked: "The Slack token was revoked. Reinstall the Slack app and update the token in Vercel.",
  account_inactive: "The Slack app's token is inactive. Reinstall the app and update the token in Vercel.",
  missing_scope: "The Slack app is missing a permission. Add it under OAuth & Permissions, reinstall the app, and retry.",
  channel_not_found: "The bot can't see that channel. For a private channel, run /invite @<bot> in it; otherwise use Create / repair channels.",
  not_in_channel: "The bot isn't in that channel. Use Create / repair channels, or /invite the bot in Slack.",
  is_archived: "The channel is archived. Unarchive it in Slack, then retry.",
  ratelimited: "Slack rate limit: still limited after several retries. Retry in a minute.",
  network_error: "Couldn't reach Slack. Retry in a minute.",
  user_is_restricted: "This person is a guest account in Slack, so the bot can't add them. Make them a full member.",
  user_is_ultra_restricted: "This person is a single-channel guest in Slack, so the bot can't add them. Make them a full member.",
  cant_invite: "Slack refused the invite (guest account or workspace settings).",
  cant_kick_self: "The bot can't remove itself.",
  restricted_action: "Workspace settings stop the bot from doing this (Slack admin → Settings & permissions).",
  invalid_email: "That email address isn't valid.",
};

/** One line an admin can act on: what went wrong and what to do. */
export function describeSlackError(err: unknown): string {
  if (err instanceof SlackError) {
    const hint = HINTS[err.code] ?? (err.code.startsWith("http_") ? "Slack had a server error. Retry in a minute." : "Slack refused the request.");
    return `${hint} [${err.method}: ${err.code}${err.needed ? `, needs ${err.needed}` : ""}]`;
  }
  return err instanceof Error ? err.message : String(err);
}

export type SlackOpts = {
  token?: string;
  fetchImpl?: typeof fetch;
  /** Waits between retries for 429, 5xx and network errors. Default 1s, 2s, 4s. */
  retryDelaysMs?: number[];
  sleep?: (ms: number) => Promise<void>;
};

/** SLACK_API_URL points the app at a fake Slack for local testing; production leaves it unset. */
const apiBase = () => (process.env.SLACK_API_URL || "https://slack.com/api").replace(/\/$/, "");

const DEFAULT_DELAYS_MS = [1000, 2000, 4000];
const MAX_RETRY_AFTER_MS = 20_000;
const TIMEOUT_MS = 10_000;

export function slackConfigured(): boolean {
  return !!process.env.SLACK_BOT_TOKEN;
}

/**
 * Calls a Slack Web API method. Retries with exponential backoff on rate limits (honouring
 * Retry-After), 5xx and network errors; never retries a Slack error such as missing_scope.
 * The token only goes in the Authorization header and never appears in errors.
 */
export async function slackApi<T = Record<string, unknown>>(method: string, body: Record<string, unknown>, opts: SlackOpts = {}): Promise<T> {
  const token = opts.token ?? process.env.SLACK_BOT_TOKEN;
  if (!token) throw new SlackError(method, "not_authed");
  const delays = opts.retryDelaysMs ?? DEFAULT_DELAYS_MS;
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));

  for (let attempt = 0; ; attempt++) {
    const canRetry = attempt < delays.length;
    let res: Response;
    try {
      res = await (opts.fetchImpl ?? fetch)(`${apiBase()}/${method}`, {
        method: "POST",
        headers: { authorization: `Bearer ${token}`, "content-type": "application/json; charset=utf-8" },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch {
      if (canRetry) { await sleep(delays[attempt]); continue; }
      throw new SlackError(method, "network_error");
    }
    if (res.status === 429 || res.status >= 500) {
      if (canRetry) {
        const retryAfter = Number(res.headers.get("retry-after"));
        await sleep(res.status === 429 && retryAfter > 0 ? Math.min(retryAfter * 1000, MAX_RETRY_AFTER_MS) : delays[attempt]);
        continue;
      }
      throw new SlackError(method, res.status === 429 ? "ratelimited" : `http_${res.status}`);
    }
    const json = (await res.json()) as { ok: boolean; error?: string; needed?: string } & T;
    if (json.ok) return json;
    if (json.error === "ratelimited" && canRetry) { await sleep(delays[attempt]); continue; }
    throw new SlackError(method, json.error ?? `http_${res.status}`, json.needed);
  }
}

// ---------- Channels ----------

export type Channel = { id: string; name: string; is_member?: boolean; is_archived?: boolean; is_private?: boolean; num_members?: number };

/** Public channel by name, or null. */
export async function getChannelByName(name: string, opts: SlackOpts = {}): Promise<Channel | null> {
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

/** Channel by id, with its member count. */
export async function getChannelById(id: string, opts: SlackOpts = {}): Promise<Channel> {
  const r = await slackApi<{ channel: Channel }>("conversations.info", { channel: id, include_num_members: true }, opts);
  return r.channel;
}

export type ChannelSetup = { topic?: string; welcome?: string };
export type EnsuredChannel = { id: string; name: string; created: boolean };

/**
 * Finds the public channel by name, or creates it. The bot joins it if it isn't a member yet (it must
 * be a member to add people). A new channel gets the topic, and the welcome message is posted and pinned.
 */
export async function ensureChannel(name: string, setup: ChannelSetup = {}, opts: SlackOpts = {}): Promise<EnsuredChannel> {
  const existing = await getChannelByName(name, opts);
  if (existing) {
    if (existing.is_member === false) await slackApi("conversations.join", { channel: existing.id }, opts);
    return { id: existing.id, name, created: false };
  }
  let id: string;
  try {
    const r = await slackApi<{ channel: Channel }>("conversations.create", { name, is_private: false }, opts);
    id = r.channel.id;
  } catch (err) {
    // Lost a race with another request, or the list missed it: look it up again instead of failing.
    if (err instanceof SlackError && err.code === "name_taken") {
      const again = await getChannelByName(name, opts);
      if (again) {
        if (again.is_member === false) await slackApi("conversations.join", { channel: again.id }, opts);
        return { id: again.id, name, created: false };
      }
    }
    throw err;
  }
  if (setup.topic) await slackApi("conversations.setTopic", { channel: id, topic: setup.topic.slice(0, 250) }, opts);
  if (setup.welcome) {
    const msg = await slackApi<{ ts: string }>("chat.postMessage", { channel: id, text: setup.welcome }, opts);
    await slackApi("pins.add", { channel: id, timestamp: msg.ts }, opts).catch(() => {}); // pin is nice-to-have
  }
  return { id, name, created: true };
}

/** Creates (or finds) #aipelabs-cohort-NN. Idempotent. */
export function createCohortChannel(cohort: number | string, setup: ChannelSetup = {}, opts: SlackOpts = {}): Promise<EnsuredChannel> {
  return ensureChannel(cohortChannelName(cohort), setup, opts);
}

/**
 * The community channel. With SLACK_COMMUNITY_CHANNEL_ID set, uses that existing channel (the bot joins
 * it if public; a private one needs /invite @bot) and never changes its topic. Otherwise finds or
 * creates #aipelabs-community by name.
 */
export async function createCommunityChannel(
  setup: ChannelSetup = {},
  opts: SlackOpts = {},
  channelId = process.env.SLACK_COMMUNITY_CHANNEL_ID,
): Promise<EnsuredChannel> {
  if (channelId) {
    const c = await getChannelById(channelId, opts);
    if (c.is_archived) throw new SlackError("conversations.info", "is_archived");
    if (c.is_member === false) {
      if (c.is_private) throw new SlackError("conversations.invite", "not_in_channel");
      await slackApi("conversations.join", { channel: c.id }, opts);
    }
    return { id: c.id, name: c.name, created: false };
  }
  return ensureChannel(communityChannelName(), setup, opts);
}

// ---------- Members ----------

/** Slack user id for an email, or null if that email isn't in the workspace yet. */
export async function getSlackUserByEmail(email: string, opts: SlackOpts = {}): Promise<string | null> {
  try {
    const r = await slackApi<{ user: { id: string; deleted?: boolean } }>("users.lookupByEmail", { email }, opts);
    return r.user.deleted ? null : r.user.id;
  } catch (err) {
    if (err instanceof SlackError && err.code === "users_not_found") return null;
    throw err;
  }
}

export async function addUserToChannel(userId: string, channelId: string, opts: SlackOpts = {}): Promise<"added" | "already"> {
  try {
    await slackApi("conversations.invite", { channel: channelId, users: userId }, opts);
    return "added";
  } catch (err) {
    if (err instanceof SlackError && err.code === "already_in_channel") return "already";
    throw err;
  }
}

export async function removeUserFromChannel(userId: string, channelId: string, opts: SlackOpts = {}): Promise<"removed" | "not_there"> {
  try {
    await slackApi("conversations.kick", { channel: channelId, user: userId }, opts);
    return "removed";
  } catch (err) {
    if (err instanceof SlackError && err.code === "not_in_channel") return "not_there";
    throw err;
  }
}

/** Errors that mean "this workspace or token can't invite through the API": fall back to the invite link. */
const ADMIN_INVITE_UNSUPPORTED = new Set([
  "not_allowed_token_type", "not_an_admin", "not_an_enterprise", "feature_not_enabled", "missing_scope",
  "team_not_found", "not_allowed", "paid_teams_only", "no_permission", "unknown_method", "invalid_auth", "not_authed",
]);
const ADMIN_INVITE_ALREADY = new Set(["already_invited", "user_already_invited", "already_in_team", "already_in_team_invited_user"]);

/**
 * Workspace invite through admin.users.invite, which only Enterprise Grid allows (org-admin user
 * token with admin.users:write). "unsupported" means use the invite-link fallback instead.
 */
export async function adminInviteToWorkspace(
  email: string,
  channelIds: string[],
  admin: { token: string; teamId: string },
  opts: SlackOpts = {},
): Promise<"invited" | "already" | "unsupported"> {
  try {
    await slackApi("admin.users.invite", { team_id: admin.teamId, email, channel_ids: channelIds.join(","), resend: false }, { ...opts, token: admin.token });
    return "invited";
  } catch (err) {
    if (err instanceof SlackError && ADMIN_INVITE_ALREADY.has(err.code)) return "already";
    if (err instanceof SlackError && ADMIN_INVITE_UNSUPPORTED.has(err.code)) return "unsupported";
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

/** Opens the channel in Slack. */
export function slackChannelUrl(channelId: string): string {
  const team = process.env.SLACK_TEAM_ID;
  return team ? `https://app.slack.com/client/${team}/${channelId}` : `https://slack.com/app_redirect?channel=${channelId}`;
}

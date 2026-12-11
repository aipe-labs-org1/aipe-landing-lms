// Slack onboarding (#31): the Slack service and the per-member flow, against a mocked Slack Web API.
// Never touches a real Slack workspace.
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  addUserToChannel,
  adminInviteToWorkspace,
  cohortChannelName,
  createCohortChannel,
  createCommunityChannel,
  describeSlackError,
  ensureChannel,
  getSlackUserByEmail,
  removeUserFromChannel,
  slackApi,
  SlackError,
  verifySlackSignature,
} from "../lib/slack.ts";
import { runSlackOffboarding, runSlackOnboarding, type FlowDeps, type SlackMember, type SlackPatch } from "../lib/slack-flow.ts";
import { isAdmin } from "../lib/env.ts";

type Call = { method: string; body: Record<string, unknown> };
type Reply = Record<string, unknown> | { __status: number; __headers?: Record<string, string>; __body?: Record<string, unknown> };
type Routes = Record<string, (body: Record<string, unknown>, n: number) => Reply>;

const NO_WAIT = { retryDelaysMs: [0, 0, 0] };

/** Fake Slack: replies per method from `routes` (n = how many times that method was called before); records calls. */
function fakeSlack(routes: Routes) {
  const calls: Call[] = [];
  const fetchImpl = (async (url: string, init: RequestInit) => {
    const method = String(url).split("/api/")[1];
    const body = JSON.parse(String(init.body));
    const n = calls.filter((c) => c.method === method).length;
    calls.push({ method, body });
    const r = routes[method]?.(body, n) ?? { ok: false, error: "unknown_method" };
    if ("__status" in r) return new Response(JSON.stringify(r.__body ?? {}), { status: r.__status as number, headers: r.__headers as Record<string, string> });
    return new Response(JSON.stringify(r), { status: 200 });
  }) as typeof fetch;
  const count = (method: string) => calls.filter((c) => c.method === method).length;
  return { calls, count, opts: { token: "xoxb-test", fetchImpl, ...NO_WAIT } };
}

// ---------- Naming ----------

test("cohort channel names are zero-padded: 1, 2, 3, 10", () => {
  assert.equal(cohortChannelName(1), "aipelabs-cohort-01");
  assert.equal(cohortChannelName(2), "aipelabs-cohort-02");
  assert.equal(cohortChannelName(3), "aipelabs-cohort-03");
  assert.equal(cohortChannelName(10), "aipelabs-cohort-10");
  assert.equal(cohortChannelName("cohort-1"), "aipelabs-cohort-01");
  assert.throws(() => cohortChannelName("pilot"));
  assert.throws(() => cohortChannelName(0));
});

// ---------- Channels ----------

function channelWorld(initial: { id: string; name: string; is_member: boolean }[] = []) {
  const channels = [...initial];
  return {
    channels,
    routes: {
      "conversations.list": () => ({ ok: true, channels, response_metadata: { next_cursor: "" } }),
      "conversations.create": (b: Record<string, unknown>) => {
        if (channels.some((c) => c.name === b.name)) return { ok: false, error: "name_taken" };
        const c = { id: `C${channels.length + 1}`, name: String(b.name), is_member: true };
        channels.push(c);
        return { ok: true, channel: c };
      },
      "conversations.join": () => ({ ok: true }),
      "conversations.setTopic": () => ({ ok: true }),
      "chat.postMessage": () => ({ ok: true, ts: "1.1" }),
      "pins.add": () => ({ ok: true }),
    } as Routes,
  };
}

test("createCohortChannel creates once with topic and pinned welcome, then reuses it (no duplicates)", async () => {
  const w = channelWorld();
  const s = fakeSlack(w.routes);
  const first = await createCohortChannel(1, { topic: "t", welcome: "w" }, s.opts);
  const second = await createCohortChannel(1, { topic: "t", welcome: "w" }, s.opts);
  assert.deepEqual(first, { id: "C1", name: "aipelabs-cohort-01", created: true });
  assert.deepEqual(second, { id: "C1", name: "aipelabs-cohort-01", created: false });
  assert.equal(s.count("conversations.create"), 1);
  assert.equal(s.count("conversations.setTopic"), 1);
  assert.equal(s.count("chat.postMessage"), 1);
  assert.equal(s.count("pins.add"), 1);
});

test("an existing channel is reused, and the bot joins it if it isn't in it", async () => {
  const w = channelWorld([{ id: "C9", name: "aipelabs-cohort-02", is_member: false }]);
  const s = fakeSlack(w.routes);
  assert.deepEqual(await createCohortChannel(2, { topic: "t" }, s.opts), { id: "C9", name: "aipelabs-cohort-02", created: false });
  assert.equal(s.count("conversations.create"), 0);
  assert.equal(s.count("conversations.join"), 1);
  assert.equal(s.count("conversations.setTopic"), 0, "never rewrites an existing channel's topic");
});

test("a create race (name_taken) resolves to the existing channel", async () => {
  let listed = 0;
  const s = fakeSlack({
    "conversations.list": () => (listed++ === 0 ? { ok: true, channels: [] } : { ok: true, channels: [{ id: "C5", name: "x", is_member: true }] }),
    "conversations.create": () => ({ ok: false, error: "name_taken" }),
  });
  assert.deepEqual(await ensureChannel("x", {}, s.opts), { id: "C5", name: "x", created: false });
});

test("channel lookup pages through conversations.list", async () => {
  const s = fakeSlack({
    "conversations.list": (b) =>
      b.cursor ? { ok: true, channels: [{ id: "C2", name: "x", is_member: true }] } : { ok: true, channels: [], response_metadata: { next_cursor: "p2" } },
  });
  assert.deepEqual(await ensureChannel("x", {}, s.opts), { id: "C2", name: "x", created: false });
});

test("community channel by configured id: joins if public, never renames or re-topics it", async () => {
  const s = fakeSlack({
    "conversations.info": () => ({ ok: true, channel: { id: "C0BQYNR3QLQ", name: "aipelabs-community", is_member: false, is_private: false } }),
    "conversations.join": () => ({ ok: true }),
  });
  assert.deepEqual(await createCommunityChannel({ topic: "t" }, s.opts, "C0BQYNR3QLQ"), { id: "C0BQYNR3QLQ", name: "aipelabs-community", created: false });
  assert.deepEqual(s.calls.map((c) => c.method), ["conversations.info", "conversations.join"]);

  const priv = fakeSlack({ "conversations.info": () => ({ ok: true, channel: { id: "G1", name: "p", is_member: false, is_private: true } }) });
  await assert.rejects(createCommunityChannel({}, priv.opts, "G1"), (e: SlackError) => e.code === "not_in_channel");
});

test("community channel without an id is found or created by name", async () => {
  const w = channelWorld();
  const s = fakeSlack(w.routes);
  const r = await createCommunityChannel({ topic: "t" }, s.opts, "");
  assert.equal(r.name, "aipelabs-community");
  assert.equal(r.created, true);
});

// ---------- Members ----------

test("user lookup: found, not in the workspace, deactivated", async () => {
  const s = fakeSlack({
    "users.lookupByEmail": (b) =>
      b.email === "in@x.com" ? { ok: true, user: { id: "U7" } }
      : b.email === "gone@x.com" ? { ok: true, user: { id: "U8", deleted: true } }
      : { ok: false, error: "users_not_found" },
  });
  assert.equal(await getSlackUserByEmail("in@x.com", s.opts), "U7");
  assert.equal(await getSlackUserByEmail("out@x.com", s.opts), null);
  assert.equal(await getSlackUserByEmail("gone@x.com", s.opts), null);
});

test("adding someone already in the channel is success; removing someone not there is success", async () => {
  assert.equal(await addUserToChannel("U1", "C1", fakeSlack({ "conversations.invite": () => ({ ok: false, error: "already_in_channel" }) }).opts), "already");
  assert.equal(await addUserToChannel("U1", "C1", fakeSlack({ "conversations.invite": () => ({ ok: true }) }).opts), "added");
  await assert.rejects(addUserToChannel("U1", "C1", fakeSlack({ "conversations.invite": () => ({ ok: false, error: "not_in_channel" }) }).opts), /not_in_channel/);
  assert.equal(await removeUserFromChannel("U1", "C1", fakeSlack({ "conversations.kick": () => ({ ok: false, error: "not_in_channel" }) }).opts), "not_there");
});

test("admin.users.invite: invited, already invited, or unsupported (falls back to the link)", async () => {
  const admin = { token: "xoxp-admin", teamId: "T1" };
  const ok = fakeSlack({ "admin.users.invite": () => ({ ok: true }) });
  assert.equal(await adminInviteToWorkspace("a@x.com", ["C1", "C2"], admin, ok.opts), "invited");
  assert.equal(ok.calls[0].body.channel_ids, "C1,C2");
  assert.equal(await adminInviteToWorkspace("a@x.com", [], admin, fakeSlack({ "admin.users.invite": () => ({ ok: false, error: "already_invited" }) }).opts), "already");
  assert.equal(await adminInviteToWorkspace("a@x.com", [], admin, fakeSlack({ "admin.users.invite": () => ({ ok: false, error: "not_allowed_token_type" }) }).opts), "unsupported");
  await assert.rejects(adminInviteToWorkspace("a@x.com", [], admin, fakeSlack({ "admin.users.invite": () => ({ ok: false, error: "invalid_email" }) }).opts));
});

// ---------- API errors, rate limits, retries ----------

test("rate limits are retried, honouring Retry-After", async () => {
  const waits: number[] = [];
  const s = fakeSlack({
    "users.lookupByEmail": (_b, n) => (n < 2 ? { __status: 429, __headers: { "retry-after": "3" } } : { ok: true, user: { id: "U1" } }),
  });
  assert.equal(await getSlackUserByEmail("a@x.com", { ...s.opts, sleep: async (ms) => { waits.push(ms); } }), "U1");
  assert.deepEqual(waits, [3000, 3000]);
});

test("5xx and network errors back off exponentially, then give up with a clear error", async () => {
  const waits: number[] = [];
  const s = fakeSlack({ "users.lookupByEmail": () => ({ __status: 503 }) });
  await assert.rejects(
    getSlackUserByEmail("a@x.com", { ...s.opts, retryDelaysMs: [100, 200, 400], sleep: async (ms) => { waits.push(ms); } }),
    (e: SlackError) => e.code === "http_503",
  );
  assert.deepEqual(waits, [100, 200, 400]);
  assert.equal(s.count("users.lookupByEmail"), 4);

  let tries = 0;
  const flaky = (async () => { if (tries++ < 1) throw new TypeError("fetch failed"); return new Response(JSON.stringify({ ok: true, user: { id: "U2" } })); }) as unknown as typeof fetch;
  assert.equal(await getSlackUserByEmail("a@x.com", { token: "t", fetchImpl: flaky, ...NO_WAIT }), "U2");

  const down = (async () => { throw new TypeError("fetch failed"); }) as unknown as typeof fetch;
  await assert.rejects(slackApi("auth.test", {}, { token: "t", fetchImpl: down, ...NO_WAIT }), (e: SlackError) => e.code === "network_error");
});

test("Slack errors such as missing_scope are not retried, and explain what to do without leaking the token", async () => {
  const s = fakeSlack({ "conversations.invite": () => ({ ok: false, error: "missing_scope", needed: "channels:write.invites" }) });
  const err = await addUserToChannel("U1", "C1", s.opts).catch((e) => e);
  assert.equal(s.count("conversations.invite"), 1);
  const text = describeSlackError(err);
  assert.match(text, /missing a permission/);
  assert.match(text, /channels:write\.invites/);
  assert.doesNotMatch(text, /xoxb/);
});

test("missing token fails clearly", async () => {
  const prev = process.env.SLACK_BOT_TOKEN;
  delete process.env.SLACK_BOT_TOKEN;
  await assert.rejects(getSlackUserByEmail("a@b.com"), (e: SlackError) => e.code === "not_authed");
  if (prev) process.env.SLACK_BOT_TOKEN = prev;
});

// ---------- Onboarding flow ----------

type TestMember = SlackMember & { slack_error?: string | null };

function member(over: Partial<SlackMember> = {}): TestMember {
  return { id: "app1", email: "meera@x.com", slack_user_id: null, slack_invite_status: null, slack_community_status: null, slack_cohort_status: null, ...over };
}

/** In-memory store standing in for cohort.applications + application_events. */
function store(m: TestMember, extra: Partial<FlowDeps> = {}) {
  const events: { action: string; detail: Record<string, unknown> }[] = [];
  const deps: FlowDeps = {
    channels: async () => ({ community: "CCOMM", cohort: "CCOH" }),
    save: async (p: SlackPatch) => { Object.assign(m, p); },
    log: async (action, detail) => { events.push({ action, detail }); },
    inviteLink: "https://join.slack.com/t/aipelabs/shared_invite/x",
    ...extra,
  };
  return { m, deps, events, actions: () => events.map((e) => e.action) };
}

/** A workspace with some members and channel memberships. */
function workspace(users: Record<string, string>, inChannel: Record<string, Set<string>> = {}, fail: Record<string, string> = {}) {
  return fakeSlack({
    "users.lookupByEmail": (b) => (users[String(b.email)] ? { ok: true, user: { id: users[String(b.email)] } } : { ok: false, error: "users_not_found" }),
    "conversations.invite": (b) => {
      const ch = String(b.channel);
      if (fail[ch]) return { ok: false, error: fail[ch] };
      const set = (inChannel[ch] ??= new Set());
      if (set.has(String(b.users))) return { ok: false, error: "already_in_channel" };
      set.add(String(b.users));
      return { ok: true };
    },
    "conversations.kick": (b) => {
      const set = inChannel[String(b.channel)];
      if (!set?.delete(String(b.user))) return { ok: false, error: "not_in_channel" };
      return { ok: true };
    },
    "admin.users.invite": () => ({ ok: true }),
  });
}

test("a paid member already in the workspace is added to both channels and marked joined", async () => {
  const ws = workspace({ "meera@x.com": "U1" });
  const st = store(member(), { slack: ws.opts });
  const r = await runSlackOnboarding(st.m, st.deps);
  assert.deepEqual(r, { ok: true, status: "joined" });
  assert.equal(st.m.slack_user_id, "U1");
  assert.equal(st.m.slack_community_status, "added");
  assert.equal(st.m.slack_cohort_status, "added");
  assert.equal(st.m.slack_error, null);
  assert.deepEqual(st.actions(), ["onboard_slack", "slack_channel_added", "slack_channel_added", "slack_added"]);
});

test("already in both channels: still joined, nothing duplicated; running twice is harmless", async () => {
  const chans = { CCOMM: new Set(["U1"]), CCOH: new Set(["U1"]) };
  const ws = workspace({ "meera@x.com": "U1" }, chans);
  const st = store(member(), { slack: ws.opts });
  assert.equal((await runSlackOnboarding(st.m, st.deps)).status, "joined");
  assert.equal(st.m.slack_community_status, "already");
  assert.equal((await runSlackOnboarding(st.m, st.deps)).status, "joined");
  assert.equal(chans.CCOMM.size, 1);
  assert.equal(chans.CCOH.size, 1);
  assert.equal(ws.count("users.lookupByEmail"), 1, "second run uses the stored user id");
});

test("not in the workspace yet: pending with the invite link, never marked joined", async () => {
  const ws = workspace({});
  const st = store(member(), { slack: ws.opts });
  assert.deepEqual(await runSlackOnboarding(st.m, st.deps), { ok: true, status: "pending" });
  assert.equal(st.m.slack_invite_status, "pending");
  assert.equal(st.m.slack_error, null);
  assert.equal(ws.count("conversations.invite"), 0);

  const noLink = store(member(), { slack: ws.opts, inviteLink: undefined });
  await runSlackOnboarding(noLink.m, noLink.deps);
  assert.match(String(noLink.m.slack_error), /SLACK_INVITE_URL/);
});

test("Enterprise Grid: one API workspace invite, never a second one", async () => {
  const ws = workspace({});
  const st = store(member(), { slack: ws.opts, admin: { token: "xoxp", teamId: "T1" } });
  assert.deepEqual(await runSlackOnboarding(st.m, st.deps), { ok: true, status: "invited" });
  assert.deepEqual(await runSlackOnboarding(st.m, st.deps), { ok: true, status: "invited" });
  assert.equal(ws.count("admin.users.invite"), 1);
  assert.ok(st.actions().includes("slack_invited"));
});

test("workspace invitation fallback: admin.users.invite unavailable → invite link", async () => {
  const ws = fakeSlack({
    "users.lookupByEmail": () => ({ ok: false, error: "users_not_found" }),
    "admin.users.invite": () => ({ ok: false, error: "not_allowed_token_type" }),
  });
  const st = store(member(), { slack: ws.opts, admin: { token: "xoxp", teamId: "T1" } });
  assert.deepEqual(await runSlackOnboarding(st.m, st.deps), { ok: true, status: "pending" });
  assert.ok(st.actions().includes("slack_invite_fallback"));
  assert.equal(st.events.find((e) => e.action === "slack_pending")?.detail.via, "invite_link");
});

test("invalid email: failed with a clear reason, no Slack calls", async () => {
  const ws = workspace({});
  const st = store(member({ email: "not-an-email" }), { slack: ws.opts });
  const r = await runSlackOnboarding(st.m, st.deps);
  assert.equal(r.ok, false);
  assert.equal(st.m.slack_invite_status, "failed");
  assert.match(String(st.m.slack_error), /valid email/);
  assert.equal(ws.calls.length, 0);
});

test("one channel failing doesn't stop the other; retrying just that channel finishes the job", async () => {
  const fail: Record<string, string> = { CCOMM: "channel_not_found" };
  const ws = workspace({ "meera@x.com": "U1" }, {}, fail);
  const st = store(member(), { slack: ws.opts });
  const r = await runSlackOnboarding(st.m, st.deps);
  assert.equal(r.ok, false);
  assert.equal(st.m.slack_invite_status, "failed");
  assert.equal(st.m.slack_community_status, "failed");
  assert.equal(st.m.slack_cohort_status, "added");
  assert.match(String(st.m.slack_error), /Community channel: The bot can't see that channel/);

  delete fail.CCOMM;
  const before = ws.count("conversations.invite");
  assert.deepEqual(await runSlackOnboarding(st.m, st.deps, { steps: ["community"] }), { ok: true, status: "joined" });
  assert.equal(ws.count("conversations.invite") - before, 1, "only the community channel was retried");
  assert.equal(st.m.slack_error, null);
});

test("Slack outage: the flow returns a failure instead of throwing, so payment and email carry on", async () => {
  const down = (async () => { throw new TypeError("fetch failed"); }) as unknown as typeof fetch;
  const st = store(member(), { slack: { token: "t", fetchImpl: down, ...NO_WAIT } });
  const r = await runSlackOnboarding(st.m, st.deps);
  assert.equal(r.ok, false);
  assert.equal(st.m.slack_invite_status, "failed");
  assert.match(String(st.m.slack_error), /Couldn't reach Slack/);

  // Even if recording the failure fails, nothing is thrown.
  const broken = store(member(), { slack: { token: "t", fetchImpl: down, ...NO_WAIT }, save: async () => { throw new Error("db down"); }, log: async () => { throw new Error("db down"); } });
  const orig = console.error;
  console.error = () => {};
  try {
    assert.equal((await runSlackOnboarding(broken.m, broken.deps)).ok, false);
  } finally {
    console.error = orig;
  }
});

test("team_join path: a known user id skips the lookup", async () => {
  const ws = workspace({});
  const st = store(member({ slack_invite_status: "pending" }), { slack: ws.opts });
  assert.equal((await runSlackOnboarding(st.m, st.deps, { knownUserId: "U9" })).status, "joined");
  assert.equal(ws.count("users.lookupByEmail"), 0);
});

test("welcome email goes out before Slack runs, and Slack never throws into payment", () => {
  const src = readFileSync(new URL("../lib/applications.ts", import.meta.url), "utf8");
  const fulfil = src.slice(src.indexOf("export async function fulfillPayment"), src.indexOf("async function sendWelcomeEmail"));
  assert.ok(fulfil.indexOf("sendWelcomeEmail(") < fulfil.indexOf("inviteToSlack("), "email first, then Slack");
});

// ---------- Offboarding ----------

test("offboarding removes the cohort channel only, keeps community, and is safe to repeat", async () => {
  const chans = { CCOMM: new Set(["U1"]), CCOH: new Set(["U1"]) };
  const ws = workspace({ "meera@x.com": "U1" }, chans);
  const st = store(member({ slack_user_id: "U1", slack_invite_status: "joined", slack_community_status: "added", slack_cohort_status: "added" }), { slack: ws.opts });
  assert.deepEqual(await runSlackOffboarding(st.m, st.deps), { ok: true, status: "removed" });
  assert.equal(chans.CCOH.has("U1"), false);
  assert.equal(chans.CCOMM.has("U1"), true, "alumni stay in the community channel");
  assert.equal(st.m.slack_cohort_status, "removed");
  assert.deepEqual(await runSlackOffboarding(st.m, st.deps), { ok: true, status: "removed" }, "second run: not_in_channel is fine");
  assert.ok(ws.calls.every((c) => c.method !== "conversations.kick" || c.body.channel === "CCOH"));
});

test("offboarding someone who never joined Slack does nothing; a Slack error is reported, not thrown", async () => {
  const st = store(member(), { slack: workspace({}).opts });
  assert.deepEqual(await runSlackOffboarding(st.m, st.deps), { ok: true, status: "not_in_slack" });

  const s = fakeSlack({ "conversations.kick": () => ({ ok: false, error: "restricted_action" }) });
  const st2 = store(member({ slack_user_id: "U1" }), { slack: s.opts });
  const r = await runSlackOffboarding(st2.m, st2.deps);
  assert.equal(r.ok, false);
  assert.match(String(st2.m.slack_error), /Workspace settings/);
});

// ---------- Events API and admin authorization ----------

test("Slack request signature", () => {
  const secret = "shh";
  const body = '{"type":"event_callback"}';
  const now = 1_800_000_000_000;
  const ts = String(now / 1000);
  const sig = "v0=" + createHmac("sha256", secret).update(`v0:${ts}:${body}`).digest("hex");
  assert.equal(verifySlackSignature(body, { timestamp: ts, signature: sig }, secret, now), true);
  assert.equal(verifySlackSignature(body + " ", { timestamp: ts, signature: sig }, secret, now), false);
  assert.equal(verifySlackSignature(body, { timestamp: ts, signature: sig }, secret, now + 10 * 60_000), false, "replay window");
  assert.equal(verifySlackSignature(body, { timestamp: ts, signature: sig }, undefined, now), false, "no secret");
});

test("admin authorization: only ADMIN_EMAILS, and every admin action checks it first", () => {
  const prev = process.env.ADMIN_EMAILS;
  process.env.ADMIN_EMAILS = "sujay@aipelabs.com, Hitesh@aipelabs.com";
  try {
    assert.equal(isAdmin("sujay@aipelabs.com"), true);
    assert.equal(isAdmin("HITESH@aipelabs.com"), true);
    assert.equal(isAdmin("meera@x.com"), false);
    assert.equal(isAdmin(null), false);
  } finally {
    if (prev === undefined) delete process.env.ADMIN_EMAILS; else process.env.ADMIN_EMAILS = prev;
  }
  const src = readFileSync(new URL("../app/admin/actions.ts", import.meta.url), "utf8");
  const actions = [...src.matchAll(/export async function (\w+)\([^)]*\)[^{]*\{\s*\n\s*(.+)/g)];
  assert.ok(actions.length >= 2);
  for (const [, name, firstLine] of actions) assert.match(firstLine, /await requireAdmin\(\)/, `${name} must call requireAdmin first`);
});

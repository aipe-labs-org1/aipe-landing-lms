// Slack onboarding helpers (#31), with a mocked Slack Web API.
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { test } from "node:test";
import { addToChannel, cohortChannelName, ensureChannel, lookupUserByEmail, removeFromChannel, slackStatus, verifySlackSignature } from "../lib/slack.ts";

type Call = { method: string; body: Record<string, unknown> };

/** Fake Slack: replies per method from `routes`; records calls. */
function fakeSlack(routes: Record<string, (body: Record<string, unknown>) => Record<string, unknown>>) {
  const calls: Call[] = [];
  const fetchImpl = (async (url: string, init: RequestInit) => {
    const method = String(url).split("/api/")[1];
    const body = JSON.parse(String(init.body));
    calls.push({ method, body });
    const reply = routes[method]?.(body) ?? { ok: false, error: "unknown_method" };
    return new Response(JSON.stringify(reply), { status: 200 });
  }) as typeof fetch;
  return { calls, opts: { token: "xoxb-test", fetchImpl } };
}

test("cohort channel names are zero-padded", () => {
  assert.equal(cohortChannelName("cohort-1"), "aipelabs-cohort-01");
  assert.equal(cohortChannelName("cohort-2"), "aipelabs-cohort-02");
  assert.equal(cohortChannelName("cohort-10"), "aipelabs-cohort-10");
  assert.throws(() => cohortChannelName("pilot"));
});

test("ensureChannel creates once, then finds the existing channel", async () => {
  const channels: { id: string; name: string; is_member: boolean }[] = [];
  const s = fakeSlack({
    "conversations.list": () => ({ ok: true, channels, response_metadata: { next_cursor: "" } }),
    "conversations.create": (b) => {
      const c = { id: "C1", name: String(b.name), is_member: true };
      channels.push(c);
      return { ok: true, channel: c };
    },
    "conversations.setTopic": () => ({ ok: true }),
    "chat.postMessage": () => ({ ok: true, ts: "1.1" }),
    "pins.add": () => ({ ok: true }),
  });
  const first = await ensureChannel("aipelabs-cohort-01", { topic: "t", welcome: "w" }, s.opts);
  const second = await ensureChannel("aipelabs-cohort-01", { topic: "t", welcome: "w" }, s.opts);
  assert.deepEqual(first, { id: "C1", created: true });
  assert.deepEqual(second, { id: "C1", created: false });
  assert.equal(s.calls.filter((c) => c.method === "conversations.create").length, 1);
  assert.equal(s.calls.filter((c) => c.method === "chat.postMessage").length, 1);
});

test("ensureChannel joins an existing channel the bot isn't in", async () => {
  const s = fakeSlack({
    "conversations.list": () => ({ ok: true, channels: [{ id: "C9", name: "aipelabs-community", is_member: false }] }),
    "conversations.join": () => ({ ok: true }),
  });
  assert.deepEqual(await ensureChannel("aipelabs-community", {}, s.opts), { id: "C9", created: false });
  assert.deepEqual(s.calls.map((c) => c.method), ["conversations.list", "conversations.join"]);
});

test("ensureChannel pages through conversations.list", async () => {
  const s = fakeSlack({
    "conversations.list": (b) =>
      b.cursor ? { ok: true, channels: [{ id: "C2", name: "x", is_member: true }] } : { ok: true, channels: [], response_metadata: { next_cursor: "p2" } },
  });
  assert.deepEqual(await ensureChannel("x", {}, s.opts), { id: "C2", created: false });
});

test("adding someone already in the channel counts as success", async () => {
  const s = fakeSlack({ "conversations.invite": () => ({ ok: false, error: "already_in_channel" }) });
  assert.equal(await addToChannel("C1", "U1", s.opts), "already");
  const s2 = fakeSlack({ "conversations.invite": () => ({ ok: true }) });
  assert.equal(await addToChannel("C1", "U1", s2.opts), "added");
  const s3 = fakeSlack({ "conversations.invite": () => ({ ok: false, error: "not_in_channel" }) });
  await assert.rejects(addToChannel("C1", "U1", s3.opts), /not_in_channel/);
});

test("lookup returns null for emails not in the workspace", async () => {
  const s = fakeSlack({ "users.lookupByEmail": (b) => (b.email === "in@x.com" ? { ok: true, user: { id: "U7" } } : { ok: false, error: "users_not_found" }) });
  assert.equal(await lookupUserByEmail("in@x.com", s.opts), "U7");
  assert.equal(await lookupUserByEmail("out@x.com", s.opts), null);
});

test("removing someone not in the channel is fine", async () => {
  const s = fakeSlack({ "conversations.kick": () => ({ ok: false, error: "not_in_channel" }) });
  assert.equal(await removeFromChannel("C1", "U1", s.opts), "not_there");
});

test("missing token fails clearly", async () => {
  const prev = process.env.SLACK_BOT_TOKEN;
  delete process.env.SLACK_BOT_TOKEN;
  await assert.rejects(lookupUserByEmail("a@b.com"), /SLACK_BOT_TOKEN/);
  if (prev) process.env.SLACK_BOT_TOKEN = prev;
});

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

test("Slack status comes from the latest slack_* event", () => {
  assert.equal(slackStatus([]).state, "none");
  const s = slackStatus([
    { action: "email_sent:welcome", created_at: "2027-01-01T10:00:00Z" },
    { action: "slack_pending", created_at: "2027-01-01T10:00:01Z" },
    { action: "slack_added", created_at: "2027-01-02T09:00:00Z", detail: { user_id: "U1" } },
  ]);
  assert.equal(s.state, "added");
  assert.equal(s.userId, "U1");
  const f = slackStatus([
    { action: "slack_added", created_at: "2027-01-02T09:00:00Z", detail: { user_id: "U1" } },
    { action: "slack_failed", created_at: "2027-01-03T09:00:00Z", detail: { error: "Slack conversations.invite: ratelimited" } },
  ]);
  assert.equal(f.state, "failed");
  assert.match(f.error!, /ratelimited/);
});

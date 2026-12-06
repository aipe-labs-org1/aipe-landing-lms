// Email sending (#29): sendEmail retries, idempotency and failure modes; templates; status; webhook signatures.
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { afterEach, beforeEach, mock, test } from "node:test";
import { sendEmail } from "../lib/email.ts";
import { emailStatus } from "../lib/email-status.ts";
import * as emails from "../lib/emails.ts";
import { COHORT } from "../lib/cohort.ts";
import { verifyResendWebhook } from "../lib/resend-webhook.ts";

const NO_WAIT = { retryDelaysMs: [0, 0] };
const env = { ...process.env };
let calls: { url: string; init: RequestInit }[] = [];

function respond(...responses: (Response | Error)[]) {
  calls = [];
  mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    const next = responses[Math.min(calls.length - 1, responses.length - 1)];
    if (next instanceof Error) throw next;
    return next.clone();
  });
}
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });

beforeEach(() => {
  process.env.RESEND_API_KEY = "re_test";
  process.env.EMAIL_FROM = "AIPE Labs <hello@aipe.test>";
  process.env.EMAIL_REPLY_TO = "team@aipe.test";
  mock.method(console, "error", () => {});
  mock.method(console, "log", () => {});
});
afterEach(() => {
  mock.restoreAll();
  process.env = { ...env };
});

const mail = { to: "asha@example.com", subject: "Hi", text: "Body", idempotencyKey: "app1:welcome" };

test("sendEmail: success sends from, reply_to and the idempotency key", async () => {
  respond(json(200, { id: "em_1" }));
  assert.deepEqual(await sendEmail(mail, NO_WAIT), { ok: true, id: "em_1", attempts: 1 });
  assert.equal(calls.length, 1);
  const headers = calls[0].init.headers as Record<string, string>;
  assert.equal(headers["Idempotency-Key"], "app1:welcome");
  assert.equal(headers.Authorization, "Bearer re_test");
  const body = JSON.parse(String(calls[0].init.body));
  assert.equal(body.from, "AIPE Labs <hello@aipe.test>");
  assert.equal(body.reply_to, "team@aipe.test");
  assert.deepEqual(body.to, ["asha@example.com"]);
});

test("sendEmail: 4xx is not retried", async () => {
  respond(json(422, { name: "validation_error", message: "Invalid `to` field" }));
  const r = await sendEmail(mail, NO_WAIT);
  assert.equal(r.ok, false);
  assert.equal(calls.length, 1);
  assert.match(r.error!, /422.*Invalid `to` field/);
});

test("sendEmail: 5xx and 429 are retried with the same key, then succeed", async () => {
  respond(json(500, { message: "boom" }), json(429, { message: "slow down" }), json(200, { id: "em_2" }));
  const r = await sendEmail(mail, NO_WAIT);
  assert.deepEqual(r, { ok: true, id: "em_2", attempts: 3 });
  assert.equal(calls.length, 3);
  const keys = calls.map((c) => (c.init.headers as Record<string, string>)["Idempotency-Key"]);
  assert.deepEqual(keys, ["app1:welcome", "app1:welcome", "app1:welcome"]);
});

test("sendEmail: gives up after the last retry", async () => {
  respond(json(503, { message: "unavailable" }));
  const r = await sendEmail(mail, NO_WAIT);
  assert.equal(r.ok, false);
  assert.equal(r.attempts, 3);
  assert.equal(calls.length, 3);
});

test("sendEmail: network errors are retried and never throw", async () => {
  respond(new TypeError("fetch failed"), new TypeError("fetch failed"), new TypeError("fetch failed"));
  const r = await sendEmail(mail, NO_WAIT);
  assert.equal(r.ok, false);
  assert.match(r.error!, /fetch failed/);
  assert.equal(calls.length, 3);
});

test("sendEmail: missing key prints the email in dev", async () => {
  delete process.env.RESEND_API_KEY;
  (process.env as Record<string, string>).NODE_ENV = "development";
  respond(json(200, {}));
  assert.deepEqual(await sendEmail(mail, NO_WAIT), { ok: true, id: "logged", attempts: 0 });
  assert.equal(calls.length, 0);
});

test("sendEmail: missing key or from fails loudly in production", async () => {
  respond(json(200, {}));
  (process.env as Record<string, string>).NODE_ENV = "production";
  delete process.env.RESEND_API_KEY;
  const noKey = await sendEmail(mail, NO_WAIT);
  assert.equal(noKey.ok, false);
  assert.match(noKey.error!, /RESEND_API_KEY/);

  process.env.RESEND_API_KEY = "re_test";
  delete process.env.EMAIL_FROM;
  const noFrom = await sendEmail(mail, NO_WAIT);
  assert.equal(noFrom.ok, false);
  assert.match(noFrom.error!, /EMAIL_FROM/);
  assert.equal(calls.length, 0);
});

test("templates: subjects and links", () => {
  const a = { name: "Asha Rao", email: "asha@example.com" };
  assert.match(emails.applicationReceived(a).subject, new RegExp(COHORT.name));
  assert.match(emails.applicationReceived(a).text, /^Hi Asha,/);
  assert.match(emails.waitlistReceived(a).subject, /waitlist/);

  const alert = emails.newApplicationAlert(["team@aipe.test"], { ...a, phone: "+919876543210", building: "bot", status: "submitted" }, "https://app.test/admin/applications");
  assert.match(alert.subject, /^New application: Asha Rao/);
  assert.match(alert.text, /https:\/\/app\.test\/admin\/applications/);
  assert.deepEqual(alert.to, ["team@aipe.test"]);

  const acc = emails.accepted(a, "https://app.test/pay/tok123", new Date("2027-01-05T10:00:00Z"));
  assert.match(acc.subject, /^You're in/);
  assert.match(acc.text, /https:\/\/app\.test\/pay\/tok123/);
  assert.match(acc.text, new RegExp(COHORT.priceLabel));

  const rej = emails.rejected(a);
  assert.match(rej.subject, /application/);
  assert.match(rej.text, new RegExp(`${COHORT.courseDays} days`));

  const w = emails.welcome(a, "https://app.test/auth/verify?token=t", "https://slack.test/invite");
  assert.match(w.subject, /^Welcome/);
  assert.match(w.text, /https:\/\/app\.test\/auth\/verify\?token=t/);
  assert.match(w.text, /https:\/\/slack\.test\/invite/);
  assert.match(emails.welcome(a, "https://app.test/x", undefined).text, /Slack invite before Day 1/);
});

test("emailStatus: latest attempt per kind wins; bounces are listed", () => {
  const t = (m: number) => new Date(Date.UTC(2027, 0, 1, 0, m));
  const s = emailStatus([
    { action: "email_failed:received", created_at: t(1), detail: { error: "HTTP 500" } },
    { action: "email_sent:received", created_at: t(2) },
    { action: "email_failed:welcome", created_at: t(3), detail: { error: "timeout" } },
    { action: "email_sent:payment_link", created_at: t(4) },
    { action: "email_bounced:payment_link", created_at: t(5), detail: { to: ["a@x.test"], bounce: { message: "mailbox full" } } },
    { action: "accepted", created_at: t(0) },
  ]);
  assert.deepEqual(s.failed, [{ kind: "welcome", error: "timeout" }]);
  assert.deepEqual(s.bounced, [{ kind: "payment_link", to: "a@x.test", type: "bounced", reason: "mailbox full" }]);
});

test("Resend webhook signature (Svix)", () => {
  const secretBytes = Buffer.from("super-secret-key");
  const secret = "whsec_" + secretBytes.toString("base64");
  const body = JSON.stringify({ type: "email.bounced", data: { email_id: "em_1" } });
  const now = 1_800_000_000_000;
  const ts = String(now / 1000);
  const sig = createHmac("sha256", secretBytes).update(`msg_1.${ts}.${body}`).digest("base64");
  const h = { id: "msg_1", timestamp: ts, signature: `v1,bogus v1,${sig}` };
  assert.equal(verifyResendWebhook(body, h, secret, now), true);
  assert.equal(verifyResendWebhook(body + " ", h, secret, now), false);
  assert.equal(verifyResendWebhook(body, { ...h, id: "msg_2" }, secret, now), false);
  assert.equal(verifyResendWebhook(body, h, secret, now + 10 * 60_000), false, "stale timestamp");
  assert.equal(verifyResendWebhook(body, h, undefined, now), false, "no secret configured");
});

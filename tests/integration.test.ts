// Integration tests: the member journey against a real Postgres (apply → accept → pay → login → onboarding → progress).
// Uses its own throwaway database `aipe_test` on the local Postgres (npm run db:start), never the dev data.
// Skipped, not failed, when Postgres isn't reachable. Email and Slack are never called (no keys set).
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { after, before, describe, test } from "node:test";
import postgres from "postgres";

const HOST = "127.0.0.1";
const PORT = process.env.LOCAL_PG_PORT ?? "54322";
const ADMIN_URL = `postgres://postgres:postgres@${HOST}:${PORT}/postgres`;
const TEST_URL = `postgres://postgres:postgres@${HOST}:${PORT}/aipe_test`;

let reachable = false;
try {
  const probe = postgres(ADMIN_URL, { max: 1, connect_timeout: 2, onnotice: () => {} });
  await probe`select 1`;
  await probe.end();
  reachable = true;
} catch {
  console.warn("integration tests skipped: local Postgres is not running (npm run db:start)");
}

describe("member journey (database)", { skip: !reachable }, () => {
  let sql: postgres.Sql;
  // Loaded after DATABASE_URL points at the test database.
  let apps: typeof import("../lib/applications.ts");
  let auth: typeof import("../lib/auth.ts");
  let progress: typeof import("../lib/progress.ts");
  let onboarding: typeof import("../lib/onboarding.ts");
  let cohortPath: typeof import("../lib/path.ts");
  let COHORT: typeof import("../lib/cohort.ts").COHORT;

  before(async () => {
    const admin = postgres(ADMIN_URL, { max: 1, onnotice: () => {} });
    await admin.unsafe("drop database if exists aipe_test with (force)");
    await admin.unsafe("create database aipe_test");
    await admin.end();
    execFileSync(process.execPath, ["scripts/migrate.mjs"], { env: { ...process.env, DATABASE_URL: TEST_URL }, stdio: "pipe" });

    process.env.DATABASE_URL = TEST_URL;
    process.env.ADMIN_EMAILS = "admin@test.example";
    process.env.APP_URL = "http://localhost:3000";
    for (const k of ["RESEND_API_KEY", "SLACK_BOT_TOKEN", "RAZORPAY_KEY_SECRET"]) delete process.env[k];

    sql = postgres(TEST_URL, { max: 2, onnotice: () => {} });
    apps = await import("../lib/applications.ts");
    auth = await import("../lib/auth.ts");
    progress = await import("../lib/progress.ts");
    onboarding = await import("../lib/onboarding.ts");
    cohortPath = await import("../lib/path.ts");
    ({ COHORT } = await import("../lib/cohort.ts"));
  });

  after(async () => {
    await sql?.end();
    await globalThis.__aipeSql?.end();
  });

  const person = (n: number) => ({ name: `Person ${n}`, email: `p${n}@test.example`, phone: "+919876543210", building: "A WhatsApp FAQ bot for my clinic" });
  const statusOf = async (id: string) => (await sql`select status from cohort.applications where id = ${id}`)[0]?.status;
  const eventsOf = async (id: string) => (await sql`select action from cohort.application_events where application_id = ${id} order by created_at, id`).map((r) => r.action as string);

  test("apply: new application is submitted; the same email again updates it, never duplicates", async () => {
    const a = await apps.submitApplication(person(1));
    assert.equal(a.status, "submitted");
    assert.equal(a.created, true);
    const again = await apps.submitApplication({ ...person(1), email: " P1@Test.Example ", building: "Something different and long enough" });
    assert.equal(again.created, false);
    assert.equal(again.id, a.id);
    const [{ n }] = await sql`select count(*)::int as n from cohort.applications where email = 'p1@test.example'`;
    assert.equal(n, 1);
    assert.ok((await eventsOf(a.id)).includes("applied"));
  });

  test("accept: sets a pay token and a 72-hour deadline; only valid statuses can be accepted", async () => {
    const { id } = await apps.submitApplication(person(2));
    assert.deepEqual(await apps.acceptApplication(id, "admin@test.example"), { ok: true });
    const [row] = await sql`select status, pay_token, pay_deadline, decided_by from cohort.applications where id = ${id}`;
    assert.equal(row.status, "accepted");
    assert.ok(row.pay_token);
    assert.equal(row.decided_by, "admin@test.example");
    const hours = (new Date(row.pay_deadline).getTime() - Date.now()) / 3_600_000;
    assert.ok(hours > 71 && hours <= 72, `deadline is ~72h away, got ${hours}`);
    const second = await apps.acceptApplication(id, "admin@test.example");
    assert.equal(second.ok, false);
  });

  test("reject: works once, and a rejected application can be accepted later", async () => {
    const { id } = await apps.submitApplication(person(3));
    assert.deepEqual(await apps.rejectApplication(id, "admin@test.example"), { ok: true });
    assert.equal(await statusOf(id), "rejected");
    assert.equal((await apps.rejectApplication(id, "admin@test.example")).ok, false);
    assert.deepEqual(await apps.acceptApplication(id, "admin@test.example"), { ok: true });
  });

  test("pay link: lookup by token, blockers per status, unknown token is rejected", async () => {
    const { id } = await apps.submitApplication(person(4));
    await apps.acceptApplication(id, "admin@test.example");
    const [{ pay_token }] = await sql`select pay_token from cohort.applications where id = ${id}`;
    const app = await apps.applicationByPayToken(pay_token);
    assert.equal(apps.payBlocker(app), null);
    assert.match(apps.payBlocker(null)!, /isn't valid/);
    assert.equal(await apps.applicationByPayToken("nope"), null);
    await sql`update cohort.applications set status = 'rejected' where id = ${id}`;
    assert.match(apps.payBlocker(await apps.applicationByPayToken(pay_token))!, /no longer active/);
  });

  test("expiry: an accepted applicant past the deadline loses the seat, and can be accepted again", async () => {
    const { id } = await apps.submitApplication(person(5));
    await apps.acceptApplication(id, "admin@test.example");
    await sql`update cohort.applications set pay_deadline = now() - interval '1 hour' where id = ${id}`;
    const [{ pay_token }] = await sql`select pay_token from cohort.applications where id = ${id}`;
    const app = await apps.applicationByPayToken(pay_token);
    assert.equal(app?.status, "expired");
    assert.match(apps.payBlocker(app)!, /expired/);
    assert.deepEqual(await apps.acceptApplication(id, "admin@test.example"), { ok: true });
    assert.equal(await statusOf(id), "accepted");
  });

  test("payment: first fulfilment grants access, repeats are harmless (checkout + webhook race)", async () => {
    const { id } = await apps.submitApplication(person(6));
    await apps.acceptApplication(id, "admin@test.example");
    await apps.attachOrder(id, "order_6");

    assert.equal((await apps.fulfillPayment({ orderId: "order_unknown", paymentId: "pay_x", source: "webhook" })).status, "unknown_order");

    const [first, second] = await Promise.all([
      apps.fulfillPayment({ orderId: "order_6", paymentId: "pay_6", source: "checkout" }),
      apps.fulfillPayment({ orderId: "order_6", paymentId: "pay_6", source: "webhook" }),
    ]);
    assert.deepEqual([first.status, second.status].sort(), ["already_paid", "granted"]);
    assert.equal(await statusOf(id), "paid");

    const users = await sql`select id from cohort.users where email = 'p6@test.example'`;
    assert.equal(users.length, 1);
    const enrol = await sql`select status, payment_id from cohort.enrollments where user_id = ${users[0].id} and cohort = ${COHORT.id}`;
    assert.deepEqual(enrol.map((r) => [r.status, r.payment_id]), [["paid", "pay_6"]]);
    const paidEvents = (await eventsOf(id)).filter((a) => a === "paid");
    assert.equal(paidEvents.length, 1);
    assert.equal((await sql`select 1 from cohort.login_tokens where email = 'p6@test.example'`).length, 1, "one welcome login link");
  });

  test("login: only paid members and admins get a magic link; links are stored hashed", async () => {
    const before = (await sql`select count(*)::int as n from cohort.login_tokens`)[0].n;
    await auth.requestMagicLink("stranger@test.example");
    await auth.requestMagicLink("p1@test.example"); // applied, not paid
    assert.equal((await sql`select count(*)::int as n from cohort.login_tokens`)[0].n, before, "no token for non-members");

    await auth.requestMagicLink(" P6@Test.Example "); // paid
    await auth.requestMagicLink("admin@test.example");
    assert.equal((await sql`select count(*)::int as n from cohort.login_tokens`)[0].n, before + 2);

    const url = new URL(await auth.createLoginLink("p6@test.example"));
    const raw = url.searchParams.get("token")!;
    assert.equal(url.pathname, "/auth/verify");
    assert.equal((await sql`select 1 from cohort.login_tokens where token_hash = ${raw}`).length, 0, "raw token never stored");
    const next = new URL(await auth.createLoginLink("p6@test.example", "/onboarding"));
    assert.equal(next.searchParams.get("next"), "/onboarding");
  });

  test("seat cap: when 20 seats are paid, new applicants wait-list and accepting is refused", async () => {
    const [{ n }] = await sql`select count(*)::int as n from cohort.applications where status = 'paid'`;
    for (let i = n; i < COHORT.seatCap; i++) {
      const p = person(100 + i);
      await sql`insert into cohort.applications (cohort, name, email, phone, building, status) values (${COHORT.id}, ${p.name}, ${p.email}, ${p.phone}, ${p.building}, 'paid')`;
    }
    const seats = await apps.seatCounts();
    assert.equal(seats.left, 0);

    const late = await apps.submitApplication(person(300));
    assert.equal(late.status, "waitlist");
    const refused = await apps.acceptApplication(late.id, "admin@test.example");
    assert.equal(refused.ok, false);
    assert.match((refused as { error: string }).error, /seats/i);
  });

  test("payment over the cap is flagged refund_needed and grants no access", async () => {
    const p = person(301);
    const [row] = await sql`insert into cohort.applications (cohort, name, email, phone, building, status, razorpay_order_id)
      values (${COHORT.id}, ${p.name}, ${p.email}, ${p.phone}, ${p.building}, 'accepted', 'order_301') returning id`;
    const r = await apps.fulfillPayment({ orderId: "order_301", paymentId: "pay_301", source: "checkout" });
    assert.equal(r.status, "refund_needed");
    assert.equal(await statusOf(row.id), "refund_needed");
    assert.equal((await sql`select 1 from cohort.users where email = ${p.email}`).length, 0);
  });

  test("revoke: a refunded member loses enrollment and sessions; running it twice is safe", async () => {
    const [{ id }] = await sql`select id from cohort.applications where email = 'p6@test.example'`;
    await sql`insert into cohort.sessions (token_hash, email, expires_at) values ('h-6', 'p6@test.example', now() + interval '1 day')`;
    assert.deepEqual(await apps.revokeMember(id, "admin@test.example"), { ok: true });
    assert.equal(await statusOf(id), "refunded");
    assert.equal((await sql`select status from cohort.enrollments e join cohort.users u on u.id = e.user_id where u.email = 'p6@test.example'`)[0].status, "refunded");
    assert.equal((await sql`select 1 from cohort.sessions where email = 'p6@test.example'`).length, 0);
    assert.deepEqual(await apps.revokeMember(id, "admin@test.example"), { ok: true });
    const before = (await sql`select count(*)::int as n from cohort.login_tokens where email = 'p6@test.example'`)[0].n;
    await auth.requestMagicLink("p6@test.example");
    assert.equal((await sql`select count(*)::int as n from cohort.login_tokens where email = 'p6@test.example'`)[0].n, before, "revoked member can't log in");
    assert.equal((await apps.revokeMember((await sql`select id from cohort.applications where email = 'p1@test.example'`)[0].id, "admin@test.example")).ok, false);
  });

  test("onboarding: saved once, editable, and flips hasOnboarded", async () => {
    const [u] = await sql`insert into cohort.users (name, email) values ('Onboard Me', 'onboard@test.example') returning id`;
    assert.equal(await onboarding.hasOnboarded(u.id), false);
    const v = { github_username: "octocat", background: "developer", idea: "A tool that does a thing", stage: "idea", ai_tool: "claude", stack: "vercel-supabase", os: "mac", ai_plan: "both", notes: undefined } as const;
    await onboarding.saveOnboarding(u.id, v as never);
    assert.equal(await onboarding.hasOnboarded(u.id), true);
    await onboarding.saveOnboarding(u.id, { ...v, github_username: "hubot" } as never);
    assert.equal((await onboarding.getOnboarding(u.id))?.github_username, "hubot");
    assert.equal((await sql`select 1 from cohort.onboarding where user_id = ${u.id}`).length, 1);
  });

  test("progress: a day is complete only when every step is done; undoing a step reopens it", async () => {
    const [u] = await sql`insert into cohort.users (name, email) values ('Learner', 'learner@test.example') returning id`;
    const lesson = { id: "codex/1-demo", course: "codex", slug: "1-demo", day: 1, steps: ["video", "content", "quiz"] } as never;
    const done = async () => (await sql`select 1 from cohort.lesson_progress where user_id = ${u.id} and lesson_slug = 'codex/1-demo'`).length === 1;

    await progress.setStep(u.id, lesson, "video", true);
    await progress.setStep(u.id, lesson, "content", true);
    assert.equal(await done(), false);
    await progress.setStep(u.id, lesson, "quiz", true, { best: 4, total: 5, attempts: 1 });
    assert.equal(await done(), true);

    await progress.setStep(u.id, lesson, "content", false);
    assert.equal(await done(), false);
    const states = await progress.memberStates(u.id);
    assert.equal(states.get("codex/1-demo")?.quiz?.data.best, 4, "step data survives");
    assert.equal(states.get("codex/1-demo")?.content?.done, false);

    await progress.setStep(u.id, lesson, "content", true);
    await progress.setStep(u.id, lesson, "quiz", true); // no data passed: keeps the old data
    assert.equal((await progress.memberStates(u.id)).get("codex/1-demo")?.quiz?.data.best, 4);
    assert.equal(await done(), true);

    await progress.rememberLesson(u.id, "codex/1-demo");
    assert.equal((await sql`select last_lesson from cohort.users where id = ${u.id}`)[0].last_lesson, "codex/1-demo");
  });
  test("cohort path: route choice sticks, reused lessons count, tasks and evidence complete a day, the team can review", async () => {
    const path = await cohortPath.getPath();
    const [u] = await sql`insert into cohort.users (name, email) values ('Path Learner', 'path@test.example') returning id`;
    const [other] = await sql`insert into cohort.users (name, email) values ('Other Learner', 'other@test.example') returning id`;
    const v = { github_username: "octocat", background: "developer", idea: "A tool that does a thing", stage: "idea", ai_tool: "both", stack: "vercel-supabase", os: "mac", ai_plan: "both", notes: undefined } as const;
    await onboarding.saveOnboarding(u.id, v as never);

    // "Both" at onboarding is ambiguous: they must choose. The choice survives a fresh read (signing in again).
    assert.deepEqual(await cohortPath.memberRoute(u.id), { tool: null, source: "none" });
    await cohortPath.saveTool(u.id, "codex");
    assert.deepEqual(await cohortPath.memberRoute(u.id), { tool: "codex", source: "chosen" });
    await cohortPath.saveTool(u.id, "claude"); // switching is allowed and replaces the choice
    assert.equal((await cohortPath.memberRoute(u.id)).tool, "claude");
    assert.equal(await cohortPath.savedTool(other.id), null, "another member is unaffected");
    await onboarding.saveOnboarding(other.id, { ...v, ai_tool: "codex" } as never);
    assert.deepEqual(await cohortPath.memberRoute(other.id), { tool: "codex", source: "onboarding" });

    // A lesson finished before the path existed (old-style completion) counts when the path reuses it.
    for (const l of (await cohortPath.memberPath(u.id)).progress.views[0].lessons) { // every required lesson on their route
      await sql`insert into cohort.lesson_progress (user_id, lesson_slug) values (${u.id}, ${l.id})`;
    }
    let mp = await cohortPath.memberPath(u.id);
    assert.equal(mp.progress.views[0].lessons[0].done, true, "reused lesson is already done");
    assert.equal(mp.progress.views[0].complete, false);

    // Tasks, then evidence, complete the day. Unfinished tasks don't.
    const d1 = path.days[0];
    await cohortPath.setDayTasks(u.id, 1, d1.tasks.map((_, i) => i).slice(0, 2), d1.tasks.length);
    mp = await cohortPath.memberPath(u.id);
    assert.deepEqual(mp.progress.views[0].tasks, { total: d1.tasks.length, done: 2 });
    await cohortPath.setDayTasks(u.id, 1, d1.tasks.map((_, i) => i), d1.tasks.length);
    await cohortPath.saveDayEvidence(u.id, 1, { starting_point: "App runs; login is broken.", repo: "https://github.com/octocat/app" }, { url: "https://github.com/octocat/app", note: "App runs; login is broken." });
    mp = await cohortPath.memberPath(u.id);
    assert.equal(mp.progress.views[0].complete, true);
    assert.equal(mp.progress.current?.day, 2);
    assert.equal((await sql`select 1 from cohort.lesson_progress where user_id = ${u.id} and lesson_slug = 'path/day-1'`).length, 1);

    // The old GitHub-updates view still reads path submissions (url and note).
    const updates = await progress.githubUpdates();
    assert.ok(updates.some((r) => r.lesson_slug === "path/day-1" && r.url === "https://github.com/octocat/app"));

    // Mentor review: shows as reviewed, and a new submission clears it.
    assert.equal(await cohortPath.setEvidenceReview(u.id, 1, "admin@test.example", true, "Looks good"), true);
    assert.equal((await cohortPath.memberPath(u.id)).progress.views[0].evidence, "reviewed");
    const queue = await cohortPath.evidenceQueue();
    const mine = queue.find((s) => s.userId === u.id && s.day === 1);
    assert.equal(mine?.reviewed, true);
    assert.equal(mine?.reviewNote, "Looks good");
    assert.equal(await cohortPath.setEvidenceReview(u.id, 2, "admin@test.example", true), false, "nothing submitted for day 2");
    await cohortPath.saveDayEvidence(u.id, 1, { starting_point: "Fixed login now.", repo: "https://github.com/octocat/app" }, { url: null, note: null });
    assert.equal((await cohortPath.memberPath(u.id)).progress.views[0].evidence, "submitted");
    await cohortPath.setEvidenceReview(u.id, 1, "admin@test.example", true);
    await cohortPath.setEvidenceReview(u.id, 1, "admin@test.example", false);
    assert.equal((await cohortPath.memberPath(u.id)).progress.views[0].evidence, "submitted");

    // Optional reading and unpublished lessons never affect progress.
    const optional = path.days[0].optional[0];
    assert.ok(optional);
    assert.equal(mp.states.has(optional), false);

    // Day 14 submission with seeded progress: every day done, the final form stored in full.
    const logic = await import("../lib/path-logic.ts");
    for (const d of path.days) {
      for (const id of logic.dayLessons(d, "claude", mp.published).required) {
        const lesson = mp.published.get(id)!;
        for (const step of logic.pathLessonSteps(lesson.steps)) await progress.setStep(u.id, lesson, step, true);
      }
      await cohortPath.setDayTasks(u.id, d.day, d.tasks.map((_, i) => i), d.tasks.length);
      if (d.day < 14) await cohortPath.saveDayEvidence(u.id, d.day, {}, { url: null, note: null });
    }
    mp = await cohortPath.memberPath(u.id);
    assert.equal(mp.progress.daysDone, 13);
    assert.equal(mp.progress.views[13].complete, false, "day 14 needs its evidence");
    const final = { live_url: "https://pilot.example.com", issue: "https://github.com/octocat/app/issues/1", pr: "https://github.com/octocat/app/pull/2", release: "Access: invite only. Config: env set. Monitoring: Sentry alert tested.", experiment: "Posted in two groups; 3 replies." };
    await cohortPath.saveDayEvidence(u.id, 14, final, { url: final.live_url, note: final.release });
    mp = await cohortPath.memberPath(u.id);
    assert.equal(mp.progress.current, null);
    assert.equal(mp.progress.daysDone, 14);
    assert.deepEqual((await cohortPath.evidenceQueue()).find((s) => s.userId === u.id && s.day === 14)?.fields, final);

    // Team view lists paid members only.
    await sql`insert into cohort.enrollments (user_id, cohort, status) values (${u.id}, ${COHORT.id}, 'paid')`;
    const team = await cohortPath.teamPathProgress();
    assert.deepEqual(team.filter((m) => m.userId === u.id).map((m) => [m.tool, m.daysDone, m.current]), [["claude", 14, null]]);
    assert.equal(team.some((m) => m.userId === other.id), false);
  });
});

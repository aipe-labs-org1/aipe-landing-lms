// The Cohort 1 guided path: the file is valid, routes converge, reused lessons count, optional and unpublished
// content never blocks, evidence is checked. Pure logic plus the real path file and lesson files.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { getAllCourses } from "../lib/content.ts";
import {
  dayLessonId, dayLessons, dayView, daysUsingLesson, evidenceStatus, evidenceSummary, nextAction, parsePath, pathLessonSteps,
  pathProblems, pathProgress, resolveRoute, sourceMap, validateEvidence,
  type CohortPath, type LessonIndex, type PublishedIndex, type States,
} from "../lib/path-logic.ts";
import type { LessonState, StepKey } from "../lib/steps.ts";

const raw = JSON.parse(readFileSync(path.join(process.cwd(), "content", "cohort-1-path.json"), "utf8"));
const cohort: CohortPath = parsePath(raw);

async function realIndexes() {
  const lessons: LessonIndex = new Map();
  const published: PublishedIndex = new Map();
  for (const c of await getAllCourses()) {
    for (const l of c.lessons) {
      lessons.set(l.id, { title: l.title, status: l.status });
      if (l.status === "ready") published.set(l.id, { id: l.id, title: l.title, steps: l.steps });
    }
  }
  return { lessons, published };
}

const done = (...steps: StepKey[]): LessonState => Object.fromEntries(steps.map((s) => [s, { done: true, data: {} }]));

test("the path file is valid: 14 days in order, every lesson id exists, nothing is both required and optional", async () => {
  assert.equal(cohort.days.length, 14);
  const { lessons } = await realIndexes();
  assert.deepEqual(pathProblems(cohort, lessons), []);
});

test("the brief's daily outcomes are in the path, in order", () => {
  const first = (n: number) => cohort.days[n - 1].outcome;
  assert.match(first(1), /Choose Claude Code or Codex/);
  assert.match(first(3), /repository instructions/);
  assert.match(first(6), /deploy a preview/);
  assert.match(first(9), /Deploy the pilot/);
  assert.match(first(11), /alert/);
  assert.match(first(14), /live URL, PR, release evidence/);
});

test("both routes converge: the outcome, tasks and evidence are the same whichever tool a member uses", () => {
  // Tool-specific content lives only in `lessons`; tasks and evidence have no tool dimension.
  for (const d of cohort.days) {
    assert.ok(d.tasks.length > 0 && d.evidence.fields.some((f) => f.required), `day ${d.day} has tasks and required evidence`);
  }
  const published: PublishedIndex = new Map();
  const claude = pathProgress(cohort, "claude", published, new Map());
  const codex = pathProgress(cohort, "codex", published, new Map());
  assert.deepEqual(claude.views.map((v) => v.tasks.total), codex.views.map((v) => v.tasks.total));
});

test("the day 14 submission asks for the live URL, issue, PR, release check and experiment", () => {
  const d14 = cohort.days[13];
  assert.deepEqual(d14.evidence.fields.filter((f) => f.required).map((f) => f.key), ["live_url", "issue", "pr", "release", "experiment"]);
});

test("unpublished and unknown lessons never reach a member", async () => {
  const { published } = await realIndexes();
  // The Marketing stubs are drafts: not in the published index at all.
  assert.equal(published.has("marketing/3-a-landing-page-that-converts"), false);
  for (const d of cohort.days) {
    for (const tool of ["claude", "codex"] as const) {
      for (const id of dayLessons(d, tool, published).required) assert.ok(published.has(id), `${id} is published`);
    }
  }
  const view = dayView({ ...cohort.days[1], lessons: { any: ["marketing/3-a-landing-page-that-converts"], claude: [], codex: [] } }, "codex", published, new Map());
  assert.equal(view.lessons.length, 0, "a draft lesson is not required");
});

test("routes: a chosen tool wins; onboarding 'both', missing or odd values force a choice", () => {
  assert.deepEqual(resolveRoute(null, "claude"), { tool: "claude", source: "onboarding" });
  assert.deepEqual(resolveRoute(null, "codex"), { tool: "codex", source: "onboarding" });
  assert.deepEqual(resolveRoute("codex", "claude"), { tool: "codex", source: "chosen" });
  for (const onboarding of ["both", undefined, null, "", "gemini"]) assert.deepEqual(resolveRoute(null, onboarding), { tool: null, source: "none" });
  assert.deepEqual(resolveRoute("nonsense", "both"), { tool: null, source: "none" });
});

test("a member with no tool still sees tool-neutral days; tool days ask them to choose", async () => {
  const { published } = await realIndexes();
  const states: States = new Map();
  assert.equal(dayView(cohort.days[0], null, published, states).needsTool, true);
  assert.equal(dayView(cohort.days[0], null, published, states).next?.kind, "tool");
  assert.equal(dayView(cohort.days[8], null, published, states).needsTool, false); // day 9 has no tool-specific lesson
});

test("a lesson counts toward a day on its lesson and quiz; the video step never blocks", () => {
  assert.deepEqual(pathLessonSteps(["video", "content", "quiz", "practical", "github"]), ["content", "quiz"]);
  assert.deepEqual(pathLessonSteps(["video", "content"]), ["content"]);
});

test("existing completion counts: a reused lesson that is already finished is done on the path", async () => {
  const { published } = await realIndexes();
  const day1 = cohort.days[0];
  const id = dayLessons(day1, "claude", published).required[0]; // first required lesson on the Claude route
  const steps = published.get(id)!.steps;
  // The member finished the whole lesson earlier (every step, as legacy completions fold in).
  const states: States = new Map(dayLessons(day1, "claude", published).required.map((r) => [r, done(...published.get(r)!.steps)] as const));
  const v = dayView(day1, "claude", published, states);
  assert.equal(v.lessons[0].done, true);
  assert.equal(v.complete, false, "tasks and evidence are still needed");
  assert.equal(v.next?.kind, "tasks");
  // Partial: only the lesson read, with a quiz still to pass if the lesson has one.
  const partial = dayView(day1, "claude", published, new Map([[id, done("content")]]));
  assert.equal(partial.lessons[0].done, pathLessonSteps(steps).every((s) => s === "content"));
});

test("a day is complete only with every task ticked, evidence submitted and required lessons done", async () => {
  // An empty published index: no lesson is required, so only tasks and evidence count. Independent of what is published.
  const published: Awaited<ReturnType<typeof realIndexes>>["published"] = new Map();
  const d = cohort.days.find((x) => x.tasks.length > 0)!;
  assert.ok(d, "some day has tasks");
  assert.equal(dayView(d, "codex", published, new Map()).lessons.length, 0);
  const tasks = (n: number): LessonState => ({ practical: { done: n === d.tasks.length, data: { checked: Array.from({ length: n }, (_, i) => i) } } });
  const base = (st: LessonState): States => new Map([[dayLessonId(d.day), st]]);

  assert.equal(dayView(d, "codex", published, base({})).complete, false);
  assert.equal(dayView(d, "codex", published, base(tasks(d.tasks.length))).complete, false, "tasks alone are not enough");
  assert.equal(dayView(d, "codex", published, base(tasks(d.tasks.length))).next?.kind, "evidence");
  const full = base({ ...tasks(d.tasks.length), github: { done: true, data: { fields: {} } } });
  assert.equal(dayView(d, "codex", published, full).complete, true);
  assert.equal(dayView(d, "codex", published, full).evidence, "submitted");
  const reviewed = base({ ...tasks(d.tasks.length), github: { done: true, data: { review: { status: "reviewed" } } } });
  assert.equal(dayView(d, "codex", published, reviewed).evidence, "reviewed");
});

test("progress points at the first incomplete day and ignores electives and optional lessons", async () => {
  const { published } = await realIndexes();
  const states: States = new Map();
  for (const d of cohort.days.slice(0, 3)) {
    states.set(dayLessonId(d.day), {
      practical: { done: true, data: { checked: d.tasks.map((_, i) => i) } },
      github: { done: true, data: { fields: {} } },
    });
    for (const id of dayLessons(d, "codex", published).required) states.set(id, done(...published.get(id)!.steps));
  }
  const p = pathProgress(cohort, "codex", published, states);
  assert.equal(p.daysDone, 3);
  assert.equal(p.current?.day, 4);
  assert.equal(p.pct, Math.round((3 / 14) * 100));
  // Optional lessons being untouched changes nothing.
  for (const d of cohort.days) for (const id of d.optional) assert.equal(states.has(id), false);
});

test("next action names the thing to do", async () => {
  const { published } = await realIndexes();
  const d = cohort.days[2];
  const v = dayView(d, "claude", published, new Map());
  const a = nextAction(d, v, published)!;
  assert.match(a.label, /Open the lesson/);
  assert.match(a.href, /^\/learn\/[a-z-]+\//);
  assert.equal(nextAction(d, { ...v, next: null }, published), null);
});

test("evidence: required fields, https links, GitHub links and text length are checked", () => {
  const fields = cohort.days[5].evidence.fields; // pr (github), preview (url), smoke (text)
  const bad = validateEvidence(fields, { pr: "not a link", preview: "http://example.com", smoke: "ok" });
  assert.equal(bad.ok, false);
  if (!bad.ok) {
    assert.match(bad.errors.pr, /github\.com|link/i);
    assert.match(bad.errors.preview, /https/);
    assert.match(bad.errors.smoke, /detail/);
  }
  const empty = validateEvidence(fields, {});
  assert.equal(empty.ok, false);
  if (!empty.ok) assert.deepEqual(Object.keys(empty.errors).sort(), ["pr", "preview", "smoke"]);

  const good = validateEvidence(fields, {
    pr: "https://github.com/hubot/app/pull/3#issuecomment-1", preview: "https://app-git-feature-me.vercel.app", smoke: "Signed up, created a task, saw it listed.",
  }, "someone-else");
  assert.equal(good.ok, true);
  if (good.ok) {
    assert.equal(good.values.pr, "https://github.com/hubot/app/pull/3");
    assert.equal(good.warnings.length, 1, "owner mismatch warns but saves");
    assert.deepEqual(evidenceSummary(fields, good.values), { url: "https://github.com/hubot/app/pull/3", note: "Signed up, created a task, saw it listed." });
  }
  assert.equal(validateEvidence(fields, { pr: "https://evil.example/hubot/app", preview: "https://x.vercel.app", smoke: "long enough text" }).ok, false);
  assert.equal(validateEvidence(fields, { pr: "https://github.com/hubot/app/pull/3", preview: "https://localhost", smoke: "long enough text" }).ok, false, "needs a real hostname");
});

test("optional evidence fields may be left empty", () => {
  const fields = cohort.days[4].evidence.fields; // day 5: checks (required), fix (optional)
  const r = validateEvidence(fields, { checks: "Checked keys, deps and data; all fine except one old package." });
  assert.equal(r.ok, true);
  if (r.ok) assert.deepEqual(Object.keys(r.values), ["checks"]);
});

test("evidence status: none until submitted, reviewed once the team marks it", () => {
  assert.equal(evidenceStatus(undefined), "none");
  assert.equal(evidenceStatus({ done: false, data: {} }), "none");
  assert.equal(evidenceStatus({ done: true, data: {} }), "submitted");
  assert.equal(evidenceStatus({ done: true, data: { review: { status: "reviewed", by: "a@b.c" } } }), "reviewed");
});

test("the source map covers every day with owner, evidence and readiness", async () => {
  const { lessons } = await realIndexes();
  const rows = sourceMap(cohort, lessons);
  assert.equal(rows.length, 14);
  for (const r of rows) {
    assert.ok(["hitesh", "sujay"].includes(r.owner));
    assert.ok(r.evidence.length > 0);
  }
  // Day 1 has a published lesson on both routes; a day without published lessons shows as a gap for the team.
  assert.equal(rows[0].readiness, "lesson");
  const gap = rows.find((r) => r.readiness === "activity");
  if (gap) assert.ok(gap.missing.length > 0);
});

test("lesson pages know which days use them", () => {
  const id = cohort.days[0].lessons.claude[0];
  assert.deepEqual(daysUsingLesson(cohort, id).map((d) => [d.day, d.role]), [[1, "required"]]);
  assert.equal(daysUsingLesson(cohort, "claude-code/1-setup-and-claude-md").some((d) => d.role === "optional"), true);
  assert.deepEqual(daysUsingLesson(cohort, "nope/nope"), []);
});

test("parsePath rejects a day out of order and a day with no required evidence", () => {
  const clone = () => JSON.parse(JSON.stringify(raw));
  const swapped = clone();
  [swapped.days[0], swapped.days[1]] = [swapped.days[1], swapped.days[0]];
  assert.throws(() => parsePath(swapped), /out of order/);
  const noEvidence = clone();
  noEvidence.days[0].evidence.fields.forEach((f: { required: boolean }) => { f.required = false; });
  assert.throws(() => parsePath(noEvidence), /required evidence/);
  const dup = clone();
  dup.days[0].evidence.fields.push({ ...dup.days[0].evidence.fields[0] });
  assert.throws(() => parsePath(dup), /repeats/);
});

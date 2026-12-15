// Daily lesson steps (#33), quiz grading (#36), GitHub links (#38), course facts (#35).
import assert from "node:assert/strict";
import { test } from "node:test";
import { splitSections } from "../lib/sections.ts";
import { courseFacts, formatMinutes, infoLines, parseMinutes } from "../lib/course-info.ts";
import {
  checkGithubUrl, gradeQuiz, isLessonDone, nextStep, stepProgress, stepsFor, type LessonState,
} from "../lib/steps.ts";

test("a lesson has the steps its content defines, in order", () => {
  assert.deepEqual(stepsFor({ hasQuiz: false, hasPractical: false }), ["content"]);
  assert.deepEqual(stepsFor({ type: "video", hasQuiz: true, hasPractical: true }), ["video", "content", "quiz", "practical", "github"]);
  assert.deepEqual(stepsFor({ videoId: "loom:abc", hasQuiz: false, hasPractical: false }), ["video", "content"]);
  // GitHub update follows practical work unless switched off, and can be switched on without it.
  assert.deepEqual(stepsFor({ hasQuiz: false, hasPractical: true, github: false }), ["content", "practical"]);
  assert.deepEqual(stepsFor({ hasQuiz: false, hasPractical: false, github: true }), ["content", "github"]);
});

test("a day is done only when every step is done", () => {
  const steps = stepsFor({ type: "video", hasQuiz: true, hasPractical: false });
  const st: LessonState = { video: { done: true, data: {} }, content: { done: true, data: {} }, quiz: { done: false, data: { best: 2 } } };
  assert.equal(isLessonDone(steps, st), false);
  assert.equal(nextStep(steps, st), "quiz");
  st.quiz = { done: true, data: {} };
  assert.equal(isLessonDone(steps, st), true);
  assert.equal(nextStep(steps, st), null);
  assert.equal(isLessonDone([], undefined), false);
});

test("course progress counts steps", () => {
  const lessons = [
    { id: "c/a", steps: stepsFor({ hasQuiz: true, hasPractical: true }) },  // content, quiz, practical, github
    { id: "c/b", steps: stepsFor({ hasQuiz: false, hasPractical: false }) }, // content
  ];
  const states = new Map<string, LessonState>([
    ["c/a", { content: { done: true, data: {} }, quiz: { done: true, data: {} } }],
    ["c/b", { content: { done: true, data: {} } }],
  ]);
  assert.deepEqual(stepProgress(lessons, states), { steps: 5, stepsDone: 3, days: 2, daysDone: 1, pct: 60 });
  assert.equal(stepProgress([], new Map()).pct, 0);
});

test("quiz grading and pass mark", () => {
  const qs = [0, 1, 2, 0, 1].map((answer, i) => ({ q: `Q${i}`, options: ["a", "b", "c"], answer }));
  const four = gradeQuiz(qs, [0, 1, 2, 0, 0]);
  assert.equal(four.score, 4);
  assert.equal(four.passed, true);
  assert.equal(four.results[4].correct, false);
  const three = gradeQuiz(qs, [0, 1, 2, null, null]);
  assert.equal(three.score, 3);
  assert.equal(three.passed, false);
  assert.equal(gradeQuiz([], []).passed, false);
  assert.equal(gradeQuiz(qs, [0, 1, 2, 0, 1], 1).passed, true);
});

test("GitHub update links", () => {
  const ok = checkGithubUrl(" https://github.com/Asha/app/commit/abc123#diff ", "@asha");
  assert.equal(ok.ok, true);
  if (ok.ok) {
    assert.equal(ok.url, "https://github.com/Asha/app/commit/abc123");
    assert.equal(ok.ownerMatches, true);
  }
  const other = checkGithubUrl("https://github.com/someone/else", "asha");
  assert.equal(other.ok && other.ownerMatches, false);
  const unknown = checkGithubUrl("https://github.com/asha/x", null);
  assert.equal(unknown.ok && unknown.ownerMatches, null);
  for (const bad of ["", "github.com/asha/x", "http://github.com/asha/x", "https://gitlab.com/a/b", "https://github.com/", "https://github.com.evil.com/a/b"]) {
    assert.equal(checkGithubUrl(bad).ok, false, bad);
  }
});

test("practical work is split out of the lesson body", () => {
  const body = "Intro\n\n<Section name=\"practical\">\n## Build it\n\nDo the thing.\n</Section>\n\nOutro\n";
  const { content, practical } = splitSections(body);
  assert.equal(practical, "## Build it\n\nDo the thing.");
  assert.ok(content.includes("Intro") && content.includes("Outro") && !content.includes("Section"));
  assert.deepEqual(splitSections("Just text"), { content: "Just text", practical: null });
});

test("course facts and durations", () => {
  assert.equal(parseMinutes("6 min"), 6);
  assert.equal(parseMinutes("1h 30m"), 90);
  assert.equal(parseMinutes("2h"), 120);
  assert.equal(parseMinutes("120"), 120);
  assert.equal(parseMinutes(undefined), 0);
  assert.equal(formatMinutes(63), "1h 3m");
  assert.equal(formatMinutes(45), "45m");
  const f = courseFacts([
    { day: 1, duration: "30 min", steps: ["video", "content", "quiz"] },
    { day: 2, duration: "1h", steps: ["content", "practical", "github"] },
  ]);
  assert.deepEqual(f, { days: 2, lessons: 2, videos: 1, quizzes: 1, projects: 1, updates: 1, minutes: 90 });
  assert.ok(infoLines(f, "Beginner").includes("1 video lesson"));
  assert.ok(infoLines(f, "Beginner").includes("Duration: 1h 30m of lessons"));
  // QA #49: a partial total misleads, so no total unless every lesson has a duration; say how many days exist so far.
  assert.equal(courseFacts([{ day: 1, duration: "30 min", steps: [] }, { day: 2, steps: [] }]).minutes, 0);
  assert.ok(infoLines(f, "Beginner", 14).includes("14 days · lessons for 2 so far"));
  assert.ok(infoLines(f, "Beginner", 2).includes("2 days"));
});

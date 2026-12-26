// Every shipped lesson is valid and complete: what a member sees can't be broken by a typo in front matter.
// (scripts/check-content.mjs also compiles the MDX; these assert the data rules.)
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { getAllCourses, getCourses, getLesson } from "../lib/content.ts";
import { getLessonAssetsFor } from "../lib/assets.ts";
import { COHORT } from "../lib/cohort.ts";
import { hashToken, newToken } from "../lib/tokens.ts";

test("courses load, each with lessons in a sensible order", async () => {
  const courses = await getCourses();
  const slugs = courses.map((c) => c.slug);
  for (const s of ["claude-code", "codex"]) assert.ok(slugs.includes(s), `${s} course present`);
  for (const c of courses) {
    for (const l of c.lessons) {
      assert.ok(l.day >= 1 && l.day <= COHORT.courseDays, `${l.id} day in range`);
      assert.ok(l.steps.length > 0, `${l.id} has steps`);
    }
  }
});

test("ready lessons: quiz answers point at a real option, passScore is a fraction, checklist items are non-empty", async () => {
  for (const c of await getCourses()) {
    for (const meta of c.lessons) {
      const lesson = await getLesson(c.slug, meta.slug);
      assert.ok(lesson, `${meta.id} loads`);
      assert.ok(lesson.passScore > 0 && lesson.passScore <= 1, `${meta.id} passScore`);
      for (const [i, q] of lesson.quiz.entries()) {
        assert.ok(q.answer < q.options.length, `${meta.id} Q${i + 1}: answer index within options`);
        assert.equal(new Set(q.options).size, q.options.length, `${meta.id} Q${i + 1}: options are distinct`);
      }
      for (const item of lesson.checklist) assert.ok(item.trim(), `${meta.id}: empty checklist item`);
    }
  }
});

test("every downloadable asset exists on disk and is on the course allow-list", async () => {
  for (const c of await getCourses()) {
    const allowed = await getLessonAssetsFor(c.slug);
    for (const meta of c.lessons) {
      const lesson = await getLesson(c.slug, meta.slug);
      for (const a of lesson!.assets) {
        assert.ok(existsSync(path.join(process.cwd(), "content", c.slug, "assets", a.file)), `${meta.id}: ${a.file} exists`);
        assert.ok(allowed.has(a.file), `${a.file} allowed`);
      }
    }
    assert.equal(allowed.has("../../.env.local"), false);
    assert.equal(allowed.has("not-listed.pdf"), false);
  }
  assert.equal((await getLessonAssetsFor("no-such-course")).size, 0);
});

test("tokens: random, URL-safe, and hashed deterministically", () => {
  const a = newToken();
  assert.notEqual(a, newToken());
  assert.match(a, /^[\w-]{40,}$/);
  assert.equal(hashToken(a), hashToken(a));
  assert.notEqual(hashToken(a), a);
  assert.equal(hashToken("x").length, 64);
});

test("cohort facts the pages depend on", () => {
  assert.equal(COHORT.seatCap, 20);
  assert.equal(COHORT.pricePaise, 499900);
  assert.equal(COHORT.courseDays, 14);
  assert.ok(COHORT.paymentWindowHours > 0);
});

test("draft lessons are hidden from members but listed for the team (QA #49)", async () => {
  const all = await getAllCourses();
  const drafts = all.flatMap((c) => c.lessons.filter((l) => l.status === "draft").map((l) => ({ course: c.slug, slug: l.slug })));
  // Whatever is a draft right now (possibly nothing) must stay out of the member view; the content set changes over time.
  const member = await getCourses();
  for (const d of drafts) {
    const course = member.find((c) => c.slug === d.course);
    assert.ok(!course?.lessons.some((l) => l.slug === d.slug), `${d.course}/${d.slug} not in the member syllabus`);
    assert.equal(await getLesson(d.course, d.slug), null, `${d.course}/${d.slug} can't be opened`);
  }
});

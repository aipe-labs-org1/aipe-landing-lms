// Notion → lesson converter (#40).
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import matter from "gray-matter";
// @ts-expect-error plain .mjs module
import { convert, slugify } from "../scripts/lib/notion-convert.mjs";
import { splitSections } from "../lib/sections.ts";

const fixture = await readFile(new URL("./fixtures/notion-codex-day1.md", import.meta.url), "utf8");
const out = convert(fixture, { day: 1, title: "Day 1 — Install Codex, VS Code Onboarding & Run Your First App" });
const { data, content } = matter(out.mdx);

test("front matter carries title, day, duration, summary and objectives", () => {
  assert.equal(data.title, "Install Codex, VS Code Onboarding & Run Your First App");
  assert.equal(data.day, 1);
  assert.equal(data.type, "video");
  assert.equal(data.duration, "120 min");
  assert.match(data.summary, /launch your first Next\.js application/);
  assert.equal(data.objectives.length, 2);
  assert.equal(data.status, "draft");
  assert.equal(out.slug, "install-codex-vs-code-onboarding-and-run-your-first-app");
});

test("quiz questions and the answer key become structured quiz data", () => {
  assert.equal(data.quiz.length, 2);
  assert.deepEqual(data.quiz[0], {
    q: "What should Codex do before a complex change?",
    options: ["Immediately implement it", "Inspect the repository and propose a plan", "Install unrelated dependencies"],
    answer: 1,
    explain: "planning bounds scope and acceptance criteria",
  });
  assert.equal(data.quiz[1].answer, 0);
  assert.ok(!content.includes("Q1."), "quiz text is not left in the lesson body");
  assert.ok(content.includes("Day 1 definition of done"), "text after the answer key is kept");
});

test("checklist items are pulled out of the practical section", () => {
  assert.equal(data.checklist.length, 3);
  const { practical, content: body } = splitSections(content);
  assert.ok(practical?.includes("Evidence template"));
  assert.ok(!practical?.includes("- [ ]"));
  assert.ok(!body.includes("Evidence template"));
});

test("Notion-only markup is cleaned and MDX-unsafe characters are escaped outside code", () => {
  assert.ok(!/<callout|<toggle|<b>|<code>|<image|<page|<properties/.test(content), "no Notion tags remain");
  assert.ok(!content.includes("LMS Lesson") && !content.includes("Diagram viewing"));
  assert.ok(!content.includes("LMS import hints"));
  assert.ok(content.includes("`{braces}`"), "braces inside code are untouched");
  assert.ok(content.includes("a &lt; sign"), "bare < is escaped");
  assert.ok(content.includes("```mermaid"), "code fences survive");
  assert.ok(content.includes("*Figure: Codex engineering lifecycle*"));
  assert.ok(out.warnings.some((w: string) => w.includes("codex-day1-lifecycle.svg")));
  assert.ok(content.includes("## Learning") === false, "objectives are in front matter, not the body");
  assert.ok(content.includes("## Agentic engineering architecture"), "section numbers are stripped from headings");
});

test("prompts become a downloadable pack", () => {
  assert.deepEqual(data.assets, [{ title: "Prompt pack", file: "day-1-prompts.md", kind: "prompt", description: "2 prompts from today's lesson" }]);
  assert.match(out.assets["day-1-prompts.md"], /## Prompt A: read-only exploration/);
  assert.match(out.assets["day-1-prompts.md"], /Do not edit files until I approve/);
});

test("a page with no quiz or practical work warns instead of failing", () => {
  const r = convert("## Setup\n\nInstall it.\n", { day: 2, title: "Day 2 — Thing" });
  assert.equal(matter(r.mdx).data.quiz, undefined);
  assert.ok(r.warnings.some((w: string) => w.startsWith("No quiz")));
});

test("slugify", () => assert.equal(slugify("Skills & Agents: Day 3!"), "skills-and-agents-day-3"));

test("Notion's escapes inside code blocks are removed, and fragmented bold quiz questions parse", () => {
  const page = [
    "## 6. Model", "", "```ts", 'export type S = "a" \\| "b";', "export interface T \\{", "  id: string;", "\\}", "```", "",
    "## 15. Knowledge assessment — five questions", "",
    "<b>Q1. What belongs in </b>[<b>AGENTS.md</b>](http://AGENTS.md)<b>?</b>", "",
    "- A. Credentials", "- B. Stable engineering rules", "",
    "<b>Q2. Does it replace IAM?</b>", "", "- A. Yes", "- B. No, it only guides agents", "",
    '<toggle heading="h3">', "Answer key — reveal after attempting", "",
    "<b>Answers:</b> Q1 <b>B</b> — stable guidance belongs in a file; Q2 <b>B</b> — permissions and policy are still required. Record score and retake.",
    "</toggle>", "",
  ].join("\n");
  const r = convert(page, { day: 2, title: "Day 2 — X" });
  const { data, content } = matter(r.mdx);
  assert.ok(content.includes('export type S = "a" | "b";'));
  assert.ok(content.includes("export interface T {") && !content.includes("\\{"));
  assert.equal(data.quiz.length, 2);
  assert.equal(data.quiz[0].q, "What belongs in `AGENTS.md`?");
  assert.equal(data.quiz[0].answer, 1);
  assert.equal(data.quiz[0].explain, "stable guidance belongs in a file");
  assert.equal(data.quiz[1].explain, "permissions and policy are still required");
});

test("one-line questions with inline A) B) C) options and a numbered answer key", () => {
  const page = [
    "## 14. Knowledge assessment", "", "One point each; pass 4/5.", "",
    "1. A role file registers a subagent. A) True B) False C) Only with Git.",
    "2. Why separate review threads? A) Reduce anchoring B) Guarantee correctness C) Grant permissions.", "",
    '<toggle heading="h3">', "Answer key and explanations — reveal after attempting", "",
    "1. <b>B</b> — role documents are instructions, not registration.",
    "2. <b>A</b> — separate context reduces anchoring.", "</toggle>", "",
  ].join("\n");
  const { data } = matter(convert(page, { day: 5, title: "Day 5 — X" }).mdx);
  assert.equal(data.quiz.length, 2);
  assert.deepEqual(data.quiz[0].options, ["True", "False", "Only with Git"]);
  assert.equal(data.quiz[0].answer, 1);
  assert.equal(data.quiz[1].answer, 0);
  assert.equal(data.quiz[1].explain, "separate context reduces anchoring");
});

test("plain `Q1. text A. one B. two` questions with a key on separate lines", () => {
  const page = [
    "## 14. Knowledge assessment", "",
    "Q1. What does a worktree isolate? A. All credentials. B. Checked-out files on a branch. C. All objects.", "",
    "Q2. Why one SHA? A. Reproducible baseline. B. No conflicts. C. Disable review.", "",
    '<toggle heading="h3">', "Answer key — reveal", "",
    "Q1 <b>B</b> — worktrees share repository resources.", "",
    "Q2 <b>A</b> — a common SHA makes review reproducible; conflicts remain possible.", "</toggle>", "",
  ].join("\n");
  const { data } = matter(convert(page, { day: 6, title: "Day 6 — X" }).mdx);
  assert.equal(data.quiz.length, 2);
  assert.deepEqual(data.quiz[0].options, ["All credentials", "Checked-out files on a branch", "All objects"]);
  assert.equal(data.quiz[0].answer, 1);
  assert.equal(data.quiz[1].answer, 0);
  assert.equal(data.quiz[1].explain, "a common SHA makes review reproducible; conflicts remain possible");
});

test("only the first text block under a Prompt heading goes in the prompt pack", () => {
  const page = "## 7. Lab\n\n### Prompt A — one\n\n```txt\nprompt one\n```\n\n```txt\nan unrelated example\n```\n\n### Prompt B — two\n\n```txt\nprompt two\n```\n";
  const r = convert(page, { day: 3, title: "Day 3 — X" });
  assert.equal(r.counts.prompts, 2);
  assert.ok(!r.assets["day-3-prompts.md"].includes("unrelated example"));
});

test("Marketing day pages: 'Practical execution' and 'Deliverable' go to the Practical work step", () => {
  const md = "<content>\n# Learning outcomes\n\n- Define a conversion.\n\n# 1. Idea\n\nText.\n\n# 12. Practical execution\n\n- [ ] Choose one conversion goal.\n- [ ] Add one primary CTA.\n\n# Deliverable\n\n<b>Landing Page Wireframe v1.</b>\n</content>";
  const o = convert(md, { day: 3, title: "Day 20 — Landing Pages", layout: "fullstack" });
  const fm = matter(o.mdx);
  assert.deepEqual(fm.data.checklist, ["Choose one conversion goal.", "Add one primary CTA."]);
  const parts = splitSections(fm.content);
  assert.match(parts.practical ?? "", /Deliverable/);
  assert.doesNotMatch(parts.content, /Deliverable/);
});

#!/usr/bin/env node
// Checks every lesson under content/: front matter, quiz answers in range, referenced assets exist, and the
// MDX body (and practical section) compiles. Run after importing from Notion: npm run content:check
import { compile } from "@mdx-js/mdx";
import matter from "gray-matter";
import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import remarkGfm from "remark-gfm";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "content");
const problems = [];
let lessons = 0;
const lessonStatus = new Map(); // "<course>/<lesson>" -> "ready" | "draft"

for (const course of (await readdir(ROOT, { withFileTypes: true })).filter((d) => d.isDirectory())) {
  const dir = path.join(ROOT, course.name);
  for (const file of (await readdir(dir)).filter((f) => /\.mdx?$/.test(f))) {
    lessons++;
    const where = `${course.name}/${file}`;
    let parsed;
    try { parsed = matter(await readFile(path.join(dir, file), "utf8")); } catch (e) { problems.push(`${where}: front matter: ${e.message}`); continue; }
    const { data, content } = parsed;
    lessonStatus.set(`${course.name}/${file.replace(/\.mdx?$/, "")}`, data.status === "draft" ? "draft" : "ready");
    if (!data.title) problems.push(`${where}: no title`);
    for (const [i, q] of (data.quiz ?? []).entries()) {
      if (!Array.isArray(q.options) || q.options.length < 2) problems.push(`${where}: quiz ${i + 1} needs at least two options`);
      else if (!Number.isInteger(q.answer) || q.answer < 0 || q.answer >= q.options.length) problems.push(`${where}: quiz ${i + 1} answer is out of range`);
    }
    for (const a of data.assets ?? []) {
      try { await stat(path.join(dir, "assets", a.file)); } catch { problems.push(`${where}: asset ${a.file} is missing from content/${course.name}/assets`); }
    }
    const m = content.match(/<Section name="practical">([\s\S]*?)<\/Section>/);
    for (const [label, src] of [["body", content.replace(/<Section name="practical">[\s\S]*?<\/Section>/, "")], ["practical", m?.[1]]]) {
      if (!src) continue;
      try { await compile(src, { remarkPlugins: [remarkGfm] }); } catch (e) { problems.push(`${where}: ${label} does not compile: ${String(e.message).split("\n")[0]} (line ${e.line ?? "?"})`); }
    }
  }
}

// The Cohort 1 path (content/cohort-1-path.json): 14 days in order, every lesson id real, every day has tasks and
// required evidence. (tests/path.test.ts runs the full schema; this catches the same slips when importing content.)
try {
  const cohort = JSON.parse(await readFile(path.join(ROOT, "cohort-1-path.json"), "utf8"));
  const drafts = new Set();
  if (!Array.isArray(cohort.days) || cohort.days.length !== 14) problems.push(`cohort-1-path.json: expected 14 days, found ${cohort.days?.length}`);
  for (const [i, d] of (cohort.days ?? []).entries()) {
    const where = `cohort-1-path.json: day ${i + 1}`;
    if (d.day !== i + 1) problems.push(`${where}: day number is ${d.day}`);
    if (!d.outcome) problems.push(`${where}: no outcome`);
    if (!d.tasks?.length) problems.push(`${where}: no tasks`);
    if (!d.evidence?.fields?.some((f) => f.required)) problems.push(`${where}: needs at least one required evidence field`);
    const ids = [...(d.lessons?.any ?? []), ...(d.lessons?.claude ?? []), ...(d.lessons?.codex ?? []), ...(d.optional ?? [])];
    for (const id of ids) {
      if (!lessonStatus.has(id)) problems.push(`${where}: lesson "${id}" does not exist`);
      else if (lessonStatus.get(id) === "draft") drafts.add(id);
    }
  }
  for (const e of cohort.electives ?? []) for (const id of e.lessons ?? []) if (!lessonStatus.has(id)) problems.push(`cohort-1-path.json: elective ${e.id} lesson "${id}" does not exist`);
  if (drafts.size) console.log(`note: ${drafts.size} lesson(s) used by the path are drafts and stay hidden from members: ${[...drafts].join(", ")}`);
} catch (e) { problems.push(`cohort-1-path.json: ${e.message}`); }

console.log(`${lessons} lessons checked`);
if (problems.length) { console.error(problems.map((p) => `✗ ${p}`).join("\n")); process.exit(1); }
console.log("all good");

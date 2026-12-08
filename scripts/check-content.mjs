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

for (const course of (await readdir(ROOT, { withFileTypes: true })).filter((d) => d.isDirectory())) {
  const dir = path.join(ROOT, course.name);
  for (const file of (await readdir(dir)).filter((f) => /\.mdx?$/.test(f))) {
    lessons++;
    const where = `${course.name}/${file}`;
    let parsed;
    try { parsed = matter(await readFile(path.join(dir, file), "utf8")); } catch (e) { problems.push(`${where}: front matter: ${e.message}`); continue; }
    const { data, content } = parsed;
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
console.log(`${lessons} lessons checked`);
if (problems.length) { console.error(problems.map((p) => `✗ ${p}`).join("\n")); process.exit(1); }
console.log("all good");

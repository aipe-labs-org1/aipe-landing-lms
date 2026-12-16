#!/usr/bin/env node
// Turns a Notion day page into an LMS lesson (#40). See docs/notion-import.md.
//
//   node scripts/notion-to-lesson.mjs <notion.md | -> --course claude-code --day 1 [--title "Day 1 — …"] [--order <n>] [--layout fullstack] [--dry]
//
// Reads Notion markdown from a file (or stdin with "-"), writes content/<course>/<day>-<slug>.mdx and any
// generated downloads to content/<course>/assets/. Prints warnings for anything it could not convert.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { convert } from "./lib/notion-convert.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const flag = (name) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : undefined; };
const input = args.find((a, i) => !a.startsWith("--") && !args[i - 1]?.startsWith("--")) ?? "-";
const course = flag("course");
const day = Number(flag("day"));
if (!course || !day) {
  console.error("Usage: node scripts/notion-to-lesson.mjs <file|-> --course <course-folder> --day <n> [--title \"…\"] [--order <n>] [--dry]");
  process.exit(1);
}

const src = input === "-" ? await new Promise((res) => { let d = ""; process.stdin.on("data", (c) => (d += c)); process.stdin.on("end", () => res(d)); }) : await readFile(input, "utf8");
const order = flag("order");
const out = convert(src, { day, title: flag("title"), layout: flag("layout"), ...(order !== undefined ? { order: Number(order) } : {}) });

const dir = path.join(ROOT, "content", course);
const file = path.join(dir, `${day}-${out.slug}.mdx`);
if (args.includes("--dry")) {
  console.log(out.mdx);
} else {
  await mkdir(path.join(dir, "assets"), { recursive: true });
  await writeFile(file, out.mdx);
  for (const [name, text] of Object.entries(out.assets)) await writeFile(path.join(dir, "assets", name), text);
  console.log(`wrote ${path.relative(ROOT, file)}`);
  for (const name of Object.keys(out.assets)) console.log(`wrote content/${course}/assets/${name}`);
}
console.log(`day ${out.day}: ${out.counts.objectives} objectives, ${out.counts.quiz} quiz questions, ${out.counts.checklist} checklist items, ${out.counts.prompts} prompts`);
for (const w of out.warnings) console.log(`warning: ${w}`);

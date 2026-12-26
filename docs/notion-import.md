# Lessons and the Notion import

Every day of a course is one lesson file, `content/<course>/<day>-<slug>.mdx`. A lesson has up to five
steps, and a member finishes the day when every step the lesson defines is done:

| Step | Comes from | Done when |
|---|---|---|
| Video | `type: video` or `videoId` in the front matter | member clicks "Mark as watched" |
| Lesson | the body of the file | member clicks "Mark as read" |
| Quiz | `quiz` in the front matter | member passes (`passScore`, default 80%) |
| Practical work | `<Section name="practical">` and/or `checklist` | every checklist item ticked |
| GitHub update | on whenever there is practical work (`github: false` turns it off) | member posts a github.com link and a note |

## Lesson front matter

```yaml
---
title: "Install Codex, VS Code Onboarding & Run Your First App"
day: 1
type: video                  # shows the Video step
videoId: "loom:abc123"       # loom:<id>, youtube:<id> or a Bunny video id. Empty = "coming soon"
duration: "120 min"
summary: "One line under the title."
status: draft                # draft = still being finished (shows in /admin/content)
objectives: ["…"]            # "By the end of today you can" box, and the course page
passScore: 0.8
quiz:
  - { q: "Question?", options: ["A", "B", "C"], answer: 1, explain: "Why B." }   # answer = option index
checklist: ["Thing to do", "Another thing"]
assets:                      # downloads, files in content/<course>/assets/
  - { title: "Prompt pack", file: "day-1-prompts.md", kind: prompt }   # kind: pdf | prompt | skill | template | other
---
```

Quiz answers never reach the browser before the member submits; the server grades them.
To add a PDF, template or skill: drop the file in `content/<course>/assets/` and list it under `assets`.
Only listed files can be downloaded, and only by signed-in members.

Course landing pages read optional fields from `content/<course>/course.json`: `level`, `instructors`
(`[{ "name": "…", "role": "…" }]`), `learn` (bullets), `about`, `audience`, `updated`.

## Importing a day from Notion

```bash
# 1. Get the page as markdown: Notion → ••• → Export → Markdown, or fetch it with the Notion connector.
# 2. Convert it:
node scripts/notion-to-lesson.mjs day-1.md --course claude-code --day 1 --title "Day 1 — Foundations"
# --dry prints the lesson instead of writing it. Warnings list anything that needs a hand.
```

It writes `content/<course>/<day>-<slug>.mdx` (as `status: draft`) and any generated downloads.

How the page is mapped, by `##` heading:

| Heading contains | Goes to |
|---|---|
| Learning outcomes / objectives | `objectives` (the numbered list) |
| Knowledge assessment / check, Quiz | `quiz`: `**Q1. text**` with `- A. option` lines, answers from a key like `Q1 **B** (why); Q2 **A** (why)` (usually inside a toggle) |
| Practical project / work, Must-dos, Checklist, Interactive exercise, Evidence, Definition of done | the Practical work step; `- [ ]` items become `checklist` |
| anything else | the Lesson step |

Also handled: the "LMS Lesson" and "Diagram viewing" callouts (read for duration and summary, then dropped), other
callouts (become notes), toggles (collapsible blocks), Notion bold/code tags, characters MDX can't take, section numbers in
headings. Prompts under `### Prompt …` headings are collected into a downloadable `day-N-prompts.md`.

Not handled: images (Notion's links expire; the caption is kept and a warning printed, so add the file to `public/`),
Mermaid diagrams (kept as code blocks). Add the video id by hand after recording.

## Full Stack Developer & Engineer (ScaleFlow) day pages

These pages use `#` for sections, HTML-ish callouts (`<aside>` in an export) and tables, and have no quiz. Pass `--layout fullstack`:

```bash
node scripts/notion-to-lesson.mjs "Day37-….md" --course <course> --day 12 --order 1 --layout fullstack
```

`--layout fullstack` drops the `# DayNN-Title` line, reads the "Estimated time" / "Timebox" and "One/Main concept" callout for `duration` and `summary`, shifts headings down one level (only when the page uses `#` sections), and turns tables into Markdown. "Learning outcome" (a sentence, not a list) becomes the single objective, and "Hands-on exercise" and "Completion checklist" become the practical work. Quizzes are written by hand afterwards. The Full Stack and Scalable Engineering courses were removed from the LMS on 2026-12-26 (they stay in Notion); if one is rebuilt, `--day` = Notion day for Days 1-14 and ceil((n-14)/2) with `--order` 1 or 2 for Days 15-42.

<page url="https://app.notion.com/p/x" icon="🚀">
<properties>
{"title":"Day 1 — Install Codex, VS Code Onboarding & Run Your First App"}
</properties>
<content>
<callout icon="🎓" color="blue_bg">
<b>LMS Lesson \| Codex Engineering — Day 1 of 7</b>

<b>Title:</b> Install Codex, master the agentic workflow and launch your first Next.js application.

<b>Estimated study:</b> 120 minutes \| <b>Level:</b> Foundation \| <b>Prerequisite:</b> VS Code and terminal access
</callout>

<callout icon="🖼️" color="gray_bg">
<b>Diagram viewing in Notion:</b> Diagram blocks are written in the Mermaid language.
</callout>

## 1. Learning outcomes and assessment

By the end of this module you can:

1. Install VS Code, Node.js LTS and Git; verify local versions.
2. Describe the agentic loop: inspect → plan → implement → verify → human review.

<b>Mastery criteria:</b> Complete the lab checklist and score at least 4/5 in the knowledge assessment.

## 2. Agentic engineering architecture

<image source="notion-file-block://42ba/69f0?space_id=1&name=codex-day1-lifecycle.svg">
Codex engineering lifecycle
</image>

Codex is a coding agent, not an infallible code generator. Use <code>{braces}</code> and a < sign safely.

```mermaid
flowchart TD
  H[Human] --> I[Codex]
```

| Stage | Evidence |
| --- | --- |
| Gather | <code>git diff</code> |

## 8. Prompt laboratory

### Prompt A: read-only exploration

```txt
Act as a senior engineer. Inspect this repository without modifying any files.
```

### Prompt B: plan a small UI

```txt
Plan a minimal Engineering Task Board. Do not edit files until I approve.
```

## 12. Interactive exercise, learner checks and evidence

- [ ] VS Code, Git and Node/npm version checks recorded
- [ ] Official Codex extension installed and authenticated
- [ ] Git diff inspected and initial commit created

<b>Evidence template:</b> learner name; date; OS; Codex version; Git commit hash.

## 13. Knowledge assessment — five questions

<b>Instructions:</b> Choose one answer per question. <b>Pass: 4/5.</b>

<b>Q1. What should Codex do before a complex change?</b>

- A. Immediately implement it
- B. Inspect the repository and propose a plan
- C. Install unrelated dependencies

<b>Q2. Which sandbox fits initial exploration of an unknown repository?</b>

- A. Read-only
- B. Unrestricted filesystem access
- C. All safeguards disabled

<toggle heading="h3">
Answer key and reasoning — reveal after attempting

<b>Answer key:</b> Q1 <b>B</b> (planning bounds scope and acceptance criteria); Q2 <b>A</b> (read-only is safer for inspection). Score 0–5; pass 4+.
</toggle>

### Completion and next lesson

<b>Day 1 definition of done:</b> A local three-column task board and a Git commit.

<b>LMS import hints:</b> Module ID CODEX-D01; duration 120m; quiz 5 points; pass threshold 80%.
</content>
</page>

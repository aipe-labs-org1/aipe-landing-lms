# The Cohort 1 guided path

Members follow 14 days, each with one outcome. The four courses stay as a reference library (`/learn#library`).
Everything about the path lives in one file: `content/cohort-1-path.json`. Edit it, run `npm test` and `npm run content:check`.

## What a day contains

| Part | In the file | What the member does |
|---|---|---|
| Outcome | `outcome` | Reads it. The wording is the cohort brief's. |
| Lessons | `lessons.any`, `lessons.claude`, `lessons.codex` (lesson ids like `codex/2-context-engineering-...`) | Reads the lesson (and passes its quiz, if it has one). Claude Code members get `any` + `claude`; Codex members get `any` + `codex`. |
| Tasks | `tasks` | Ticks them off. Same for both tools, so both routes reach the same outcome. |
| Evidence | `evidence.fields` (`text`, `url` or `github`; `required`) | Submits links and short notes. The team can mark a submission reviewed. |
| Optional | `optional` | Reading that never affects progress. Electives work the same way (`electives`). |
| Source (team only) | `source.owner`, `source.notion`, `source.missing` | Shown in `/admin/path` and `docs/cohort-path-source-map.md`. |

A day is complete when every published required lesson is done (its lesson step and quiz), every task is ticked, and the evidence is submitted. **Video never blocks**, and neither do optional lessons, the lessons' own practical and GitHub steps, or electives. Days are not date-locked (cohort dates are still open, #1).

## What reaches members

Only lessons with `status: ready`. A lesson that is a draft, or an id that does not exist, is left out of the member's day and listed for the team in `/admin/path`. A day with no published lesson still works: it runs on its tasks and evidence ("activity only"). `npm run content:check` fails on ids that do not exist and prints which path lessons are drafts.

## Claude Code or Codex

1. If the member chose a tool on their path page, that wins.
2. Otherwise the onboarding answer, if it is Claude Code or Codex.
3. Otherwise ("Not sure yet" or no answer) tool days ask them to choose; the chooser is on Day 1 and any tool day. Switching later is allowed; progress is kept.

## Where progress is stored

No migration. Path progress reuses `cohort.step_progress` with stand-in lesson ids:

| Row (`lesson_slug`, `step`) | Meaning |
|---|---|
| `path/day-N`, `practical` | Tasks ticked: `data.checked` is a list of task indexes |
| `path/day-N`, `github` | Evidence submitted: `data.fields`, `data.submittedAt`; `data.review` once the team reviews it (also `data.url` and `data.note`, so `/admin/progress` still lists it) |
| `path/route`, `content` | The member's chosen tool: `data.tool` |

Lesson progress is the existing progress: finishing a lesson in any course counts on the path wherever the path uses that lesson id. Old-style "marked complete" lessons count too.

## Rehearsal and launch

- Text-first rehearsal by 18 December: every day is completable without video.
- Real videos are added in the first week of January by setting `videoId` on the lesson; nothing else changes.
- Production launch is planned for 11 to 15 January and needs separate sign-off from Hitesh. Merging this to `main` deploys it, so keep the PR open until then.

## Checking a change

```bash
npm run typecheck && npm test && npm run content:check && npm run build
npm run path:map > docs/cohort-path-source-map.md   # refresh the source map after editing the path or lesson status
```
Manual QA: a fresh Claude Code member, a fresh Codex member, a returning member, an unpaid visitor (sent to /apply) and the Day 14 submission. Owners: Hitesh (engineering content, sign-off), Sujay (publishing, founder marketing exercises, QA).

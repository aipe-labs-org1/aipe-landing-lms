# Context Engineering, AGENTS.md, Git & Real Task CRUD: prompt pack

## Prompt A — inspect without edits

```txt
Act as a senior software architect. Inspect this Engineering Task Board.
Identify component boundaries, current state, TypeScript types, package
scripts, client/server boundaries, dependencies and risks.
Recommend the smallest change supporting task CRUD and browser persistence.
Cite actual filenames; distinguish facts from assumptions.
Do not modify files.
```

## Prompt B — plan implementation first

```txt
Read AGENTS.md and inspect the current application.
Plan Task CRUD with create/edit/delete, status changes and browser persistence.

Rules:
- Shared Task type and validation independent of React.
- Reject blank titles, titles >120 characters and descriptions >1000.
- Validate persisted data at runtime.
- Handle malformed storage without silently overwriting it.
- Avoid server/client hydration mismatches.
- Responsive accessible UI.
- No external database, API, authentication or extra dependencies.

Return: file-by-file plan, data flow, failure paths, acceptance criteria,
tests and migration trade-offs. Do not edit until I approve.
```

## Prompt C — domain and storage only

```txt
Implement only the approved task types, validation and localStorage adapter.
Use stable IDs, ISO timestamps, trimmed titles, bounded descriptions,
allowed status values and a versioned storage key.
Return a safe error when storage is malformed or unavailable.
Do not overwrite corrupt stored data silently.
Keep code independent of React. Do not modify UI files.
Run applicable quality checks and report actual results.
```

## Prompt D — build the UI

```txt
Implement Task CRUD UI using the existing domain/storage modules.
Provide add, edit, delete with confirmation, and status changes.
Render three columns and empty-state messages. Support keyboard navigation,
visible validation errors, responsive layout and loading/error states.

Initialize from localStorage only on the client.
Do not overwrite existing stored tasks before initialization completes.
Handle persistence failures visibly.
Preserve IDs and createdAt on edits.
Reuse existing components; avoid extra packages.
Run lint and build. Report changed files and exact outcomes.
Do not commit or push.
```

## Prompt E — independent code review

```txt
Act as an independent senior React and TypeScript reviewer.
Review uncommitted changes without editing.
Look for hydration bugs, initialization races, lost stored tasks,
duplicate IDs, missing runtime validation, unsafe mutation,
accessibility failures and unnecessary complexity.
Report severity, affected file/line, evidence, reproduction and fix.
Separate confirmed failures from untested risks.
Do not invent test results.
```

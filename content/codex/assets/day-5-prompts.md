# Agent Roles, Delegation & Security/QA Reviews: prompt pack

## 1. Run independent security review

```txt
Read AGENTS.md and docs/agent-roles/security-reviewer.md.
Inspect the Day 4 baseline commit recorded in docs/learning/day05.md.
Review GET/POST /api/tasks, body parsing, validation, store,
error handling and browser persistence boundaries.
Check actual byte limits, server-owned fields and capacity invariants.
Treat the local unauthenticated API as an explicit lab limitation.
Return evidence-backed findings with severity and confidence.
Do not edit, install, disclose secrets or contact external systems.
List what you did not inspect.
```

## 2. Run independent QA review

```txt
Read AGENTS.md and docs/agent-roles/qa-reviewer.md.
Review the same Day 4 baseline independently.
Build a requirement-to-test matrix for API and existing UI.
Inspect configured scripts and request approval for local checks.
Test success, malformed JSON, invalid fields, actual byte limits,
capacity, failed-write invariants and existing CRUD/search behavior.
Report exact commands, exit statuses, actual observations and gaps.
Do not modify source or assume browser tests were executed.
```

## 3. Triage findings as engineering lead

```txt
Act as engineering lead. Read both independent reports and baseline.
Deduplicate by root cause, not wording. Verify cited evidence.
Classify confirmed, hypothesis, accepted limitation or rejected.
Prioritize by impact, likelihood and confidence.
Select one smallest meaningful improvement and define acceptance tests.
If no defect is confirmed, select a documented test coverage improvement.
Do not edit until I approve. Do not suppress or downgrade findings
merely to make the release pass.
```

## 4. Implement one approved improvement

```txt
Implement only the approved finding ID from day05-triage.md.
First reproduce the defect or demonstrate the coverage gap.
Add a focused regression test using existing tooling.
Make the smallest safe change. Preserve the API contract,
browser localStorage, CRUD and search behavior.
Run the regression and configured checks. Report actual results.
Do not add dependencies, commit, push or deploy without approval.
```

## 5. Independent re-review and handoff

```txt
Re-review the approved finding against the original baseline and current diff.
Verify the original reproduction no longer fails and the regression test
covers the stated risk. Use $verify-nextjs for configured checks.
Report actual command results, remaining risks and unexecuted checks.
Do not edit or close the finding without evidence.
```

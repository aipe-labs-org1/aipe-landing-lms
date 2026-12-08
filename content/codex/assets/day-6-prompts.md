# Worktrees, Parallel Codex, CI, Testing & Performance: prompt pack

## 1. Worker A — UI accessibility and regression

```txt
Read AGENTS.md and inspect the Day 3 search/filter UI.
Confirm pwd, branch and baseline SHA.
Use $plan-feature to propose a minimal accessibility improvement.
Preserve case-insensitive combined filters, CRUD and localStorage.
Provide accessible names, keyboard operation, visible focus and
appropriate empty-state feedback. Do not rebuild existing features.
Do not edit API, shared domain, package files or CI.
Wait for approval; then implement, run configured checks and report
actual results and pending manual browser checks. Do not commit.
```

## 2. Worker B — deterministic API tests

```txt
Read AGENTS.md. Confirm pwd, branch and baseline SHA.
Inspect package.json, lockfile, API route and Day 5 tests.
Plan deterministic API contract tests using existing tooling.
Cover valid GET/POST, malformed JSON, blank/oversized title,
invalid status, unknown/server-owned fields, wrong media type,
actual streamed byte limit, capacity and no mutation on failure.
Use isolated fixtures or a fresh dedicated local server.
Do not edit UI or shared domain. If a source seam or new dependency
is required, explain why and wait for approval.
Implement approved tests, run them, report actual exit codes.
Do not commit or claim unexecuted checks passed.
```

## 3. Codex CI prompt

```txt
Read AGENTS.md, package.json, lockfile and existing CI.
Create a minimal GitHub Actions quality workflow for PRs and
pushes to the actual default branch. Use project-compatible Node,
npm ci, lint, exact non-watch tests and build.
Use read-only contents permission, no persisted checkout credentials,
no secrets, no deployment, bounded timeout.
Explain action pinning and untrusted PR risks.
Do not use pull_request_target or silently skip tests.
Run local checks; report actual results and remote CI as pending
unless a real run was inspected. Do not push or change repo settings.
```

## 4. Performance and accessibility lab

```txt
Inspect my recorded profiling trace and dataset.
Identify one evidence-backed bottleneck, if any.
Propose the smallest change and explain tradeoffs.
Do not optimize speculatively or add dependencies.
Preserve behavior and accessibility. Wait for approval.
Compare before/after under identical conditions and report
actual measurements; if no improvement, recommend reverting.
```

## 5. Final verification and cleanup

```txt
Use $verify-nextjs on integration/day06.
Inspect both worker commits and the CI workflow.
Run configured lint, non-watch tests and build.
Check scope, regression evidence, security and unresolved risks.
Report exact commands and exit codes, pending manual checks,
and whether remote CI was actually inspected. Do not edit or push.
```

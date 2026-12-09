# MCP, API Routes, Debugging & Tool Safety: prompt pack

## 1. Configure official documentation MCP

```txt
List the available MCP tools and identify the official OpenAI developer docs server.
Use only its documentation retrieval capability to explain skills versus MCP.
Cite actual source URLs and distinguish retrieved facts from assumptions.
Do not edit files, install tools, or send repository contents to external services.
```

## 2. Design the API contract

```txt
Use $plan-feature and read AGENTS.md. Inspect actual Day 3 domain types and validation.
Plan GET and POST /api/tasks using Next.js App Router route handlers.
Reuse domain rules, but validate unknown JSON at runtime on the server.
Use a bounded process-local store (100 tasks), 16 KiB actual request body limit,
server-generated UUID and ISO timestamps. Return 200/201/400/413/415/409
as appropriate, with safe JSON errors and no-store headers.
Explain restart, concurrency, deployment and unauthenticated access limitations.
Keep existing browser CRUD, search and localStorage unchanged.
Provide file-by-file plan, tests and migration non-goals. Do not edit yet.
```

## 3. Implement the server increment

```txt
src/app/api/tasks/route.ts
src/domain/task.ts
src/domain/task-validation.ts
src/lib/server/task-store.ts
src/lib/server/read-json.ts
docs/api.md
docs/learning/day04.md
```

## 4. Implement the server increment

```txt
Implement only the approved GET/POST API and server modules.
Reuse existing task types and validation where appropriate.
Reject malformed JSON, non-object bodies, unknown fields, invalid statuses,
blank/oversized titles and descriptions. Enforce actual streamed byte limit.
Return safe JSON errors without stack traces or raw input; set Cache-Control: no-store.
Generate IDs and timestamps on the server; bound the in-memory store.
Do not modify the UI or localStorage, add external services, or deploy.
Add focused tests using existing tooling or propose a minimal test runner first.
Document the API and run configured checks; report actual results.
```

## 5. Automated tests and regression matrix

```txt
Inspect package.json and existing test configuration.
Add deterministic tests for validation, storage capacity and HTTP response behavior.
Use isolated store instances or reset fixtures; avoid order-dependent tests.
Test actual byte limits, malformed JSON, unknown keys and failed-write invariants.
Do not claim integration coverage from unit tests alone.
Run configured tests and report exact commands, exit statuses and gaps.
```

## 6. Verify and hand off

```txt
Use $verify-nextjs to inspect the Day 4 changes.
Run configured lint, build and tests; report actual results.
Review server validation, byte limits, storage bounds, cache behavior,
error leakage and unchanged browser persistence. List unexecuted manual checks.
Do not modify files or commit.
```

## 7. Debug from evidence

```txt
Read AGENTS.md and inspect the actual route and server logs.
Reproduce the failing request; report expected versus actual status.
Trace the failure to a specific file and line, with evidence.
Propose the smallest safe fix and a regression test.
Wait for approval before editing. After approval rerun the original request
and relevant checks. Do not suppress errors or fabricate results.
```

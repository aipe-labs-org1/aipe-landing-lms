# Discover, Build & Test Reusable Codex Skills: prompt pack

## 1. Discover skills safely

```txt
Inspect the current repository and list skills available to this session that are relevant to Next.js verification or feature planning. Cite their paths and descriptions. Distinguish discovered skills from suggested ones. Do not install, edit or execute anything. Report unsupported discovery features explicitly.
```

## 2. Anatomy of a skill

```txt
.agents/skills/
  verify-nextjs/
    SKILL.md
    references/       # optional
    scripts/          # optional
  plan-feature/
    SKILL.md
```

## 3. Lab A — create verify-nextjs

```txt
Use $verify-nextjs to verify the current Task Board change. First identify the skill path and configured scripts. Run only permitted checks, report actual exit statuses and distinguish manual checks from executed checks. Do not modify files.
```

## 4. Practical application — task search and filter

```txt
Use $plan-feature to plan task search and status filtering in the existing Engineering Task Board. Inspect actual files and reuse existing TaskStatus values. Search title and optional description case-insensitively after trimming the query. Combine search and status with AND. Show an accessible no-results state and clear filters control. Preserve existing CRUD and localStorage behavior. Return file changes, acceptance criteria, edge cases, test plan and rollback. Do not edit files.
```

## 5. Practical application — task search and filter

```txt
Implement the approved task search and status filter plan. Use derived state rather than persisting filtered task arrays. Preserve original task records, IDs and timestamps. Keep the existing three columns, CRUD and persistence. Provide labelled search and status controls and a clear filters action. Handle missing descriptions and empty queries. No new packages or API. Run configured lint/build and relevant tests; report actual results. Do not commit or push.
```

## 6. Troubleshooting

```txt
Investigate the failed skill or application check. Read applicable instructions and actual files. Identify whether discovery, selection, execution or verification failed. Provide evidence, smallest safe correction and a repeatable regression case. Do not edit until approved or claim unexecuted checks passed.
```

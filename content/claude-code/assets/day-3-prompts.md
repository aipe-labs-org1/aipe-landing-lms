# Automation with Skills: Building Reusable SKILL.md Workflows: prompt pack

## 1. Anatomy of a `SKILL.md`

```txt
.claude/skills/
  triage-logs/
    SKILL.md          <- required: frontmatter + instructions
    scripts/           <- optional: helper scripts, executed not loaded
      fetch_logs.py
    references/         <- optional: reference docs, loaded only if read
      log-schema.md
```

## 2. Dynamic context injection

```txt
## Current changes
!`git diff HEAD`
```

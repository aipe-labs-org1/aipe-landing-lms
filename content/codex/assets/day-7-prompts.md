# Production Engineering Capstone & Codex Delivery Playbook: prompt pack

## 1. Independent repo audit prompt

```txt
Act as an engineering lead conducting a release readiness audit.
Inspect AGENTS.md, package.json, route handlers, UI, skill files,
tests, CI and README. Do not edit. Produce:
- Architecture diagram and data flow
- Requirement-to-test traceability table
- Security issues ranked by risk with evidence
- Operational / observability gaps
- Performance and accessibility questions
- Release blockers versus follow-ups
Cite exact files. Distinguish observed from assumed facts.
```

## 2. Developer experience and documentation

```txt
Update README for a new teammate: prerequisites, installation,
environment variables (names only, no secrets), running locally,
testing, build, architecture, troubleshooting, limitations, and
how to use AGENTS.md and project skills. Do not claim a step works
without inspecting the scripts or verifying it.
```

## 3. Final handoff prompt

```txt
Produce a release-candidate handoff with:
summary of user-visible features; architecture; exact executed
quality checks and outcomes; commit references; unresolved bugs;
security and data limitations; environment/setup instructions;
deployment prerequisites; rollback plan; prioritized next 10 tasks.
Do not claim unperformed steps were completed.
```

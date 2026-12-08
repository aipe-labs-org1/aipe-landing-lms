# Install Codex, VS Code Onboarding & Run Your First App: prompt pack

## Prompt A: read-only exploration

```txt
Act as a senior Next.js and TypeScript engineer.

Inspect this repository without modifying any files.
Explain:
1. Application architecture and routes.
2. Directory layout and main entry point.
3. Dependencies and package scripts.
4. How to run, lint and build it.

Cite actual filenames and state unknowns rather than guessing.
```

## Prompt B: plan a small UI

```txt
Plan a minimal Engineering Task Board using the existing Next.js scaffold.

Functional requirements:
- Three status columns: To Do, In Progress, Completed.
- Three static sample tasks with title, description and creation date.
- Reusable task card and status column components.

Return a file-by-file plan, architecture, acceptance criteria and test plan.
No database, API, authentication or persistence today.
Do not edit files until I approve.
```

## Prompt C: implement approved plan

```txt
Implement only the approved static Engineering Task Board screen.

Reuse current project conventions. Do not add external services or
unnecessary packages. Run the available lint and build scripts.
Return changed files, exact command results and known limitations.
Do not commit, push or deploy automatically.
```

## Prompt D: independent review

```txt
Act as an independent senior software engineer.
Inspect the uncommitted Git diff and relevant files without editing.
Review TypeScript safety, component boundaries, accessibility,
responsive behavior, complexity and security.
Rank each finding by severity; cite exact files and evidence.
Do not claim tests passed without having executed them.
```

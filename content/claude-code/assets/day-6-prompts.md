# Parallel Development & Agentic Validation: Worktrees + /chrome: prompt pack

## 1. Bring your secrets along

```txt
.env
.env.local
config/secrets.json
```

## 2. `/chrome` in Parallel Workflows — Automated Visual Regression

```txt
/chrome open localhost:5173, screenshot the login page and the dashboard, 
and compare against what they looked like before this merge — flag any 
visual regression
```

## 3. Merging Worktree Branches (and Resolving Real Conflicts)

```txt
we have a merge conflict in package.json between worktree-backend and 
worktree-frontend — explain what each branch changed and why, then 
propose a resolution that keeps both sets of dependencies
```

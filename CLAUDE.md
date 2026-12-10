# CLAUDE.md: aipe-landing-lms

Read this first on every task. Keep it current: when you change how something works, update the matching section.

## What this is
Website and LMS for **AIPE Labs Cohort 1** (14-day, India-only cohort; builders ship a product with Claude Code and Codex). Flow: landing `/` → `/apply` → team review in `/admin` → emailed `/pay/<token>` (Razorpay, ₹4,999) → magic-link login → `/onboarding` once → `/learn`.
Strategy and curriculum live in the sibling repo `aipe-labs-repo`. Lesson content source of truth is Notion. Domain: aipelabs.com (Hostinger DNS, Vercel hosting, project `aipe3/aipe-landing-lms`). Email from `hello@aipelabs.com` via Resend.

## Stack
Next.js 16 App Router, React 19 (server actions, `useActionState`), TypeScript, MDX (`next-mdx-remote`, gray-matter, zod), Postgres via `postgres.js`, Supabase in production, RLS on with no policies. Node 22 (native TS type stripping for tests).

## Commands
- `npm run db:start | db:seed | db:reset` local Postgres on port 54322; `npm run local:start` dev server. Seeded logins: `meera@seed.test`, `admin@seed.test`; magic links print in the dev server log.
- `npm run db:migrate` applies `db/migrations/*.sql` to `DATABASE_URL` (local by default). Production: `node --env-file=.env.production.local scripts/migrate.mjs`, only when the user has asked for it.
- `npm run typecheck`, `npm test`, `npm run content:check` (validates lesson front matter, quiz ranges, asset files, MDX compile), `npm run build`. Run all four before pushing.
- Notion import: `node scripts/notion-to-lesson.mjs <file|-> --course <folder> --day <n> [--title ..] [--order n] [--dry]` (see `docs/notion-import.md`).

## Secrets and environments
- `.env.local` is the local DB. `.env.production.local` holds production values and is git-ignored (`.env*`). Never print, log or commit secret values; to check a URL, print only host and port.
- Vercel marks `DATABASE_URL` sensitive, so `vercel env pull` returns a masked value.
- `PLACEHOLDER_VIDEO_ID` is shown for every lesson without its own `videoId`. Set to `youtube:fl1DSmwQKKY` (official "What is Claude Code?" video) on Vercel production and preview and in `.env.local`; replace per lesson as real videos arrive.
- Production changes (migrations, env vars, deploys) need the user's go-ahead each time. Migration 006 was applied to production on 2026-12-09 at the user's request.

## Daily lesson model
Five steps per day, stored per member in `cohort.step_progress` (migration 006): `video`, `content`, `quiz`, `practical`, `github`. A day is complete when all its steps are done; `lesson_progress` is kept in sync.
- Quiz is graded on the server (answers never reach the client), pass is 80%, best score kept, a pass is never undone.
- Practical is a checklist from front matter; the GitHub step takes a github.com or gist link (soft warning if the owner differs from the onboarding username).
- Pure logic lives in `lib/steps.ts`, tested in `tests/steps.test.ts`.

## Code map
- `lib/content.ts` loads and validates MDX; `lib/sections.ts` splits `<Section name="practical">`; `lib/progress.ts` progress queries; `lib/assets.ts` and `app/learn/assets/[course]/[file]/route.ts` gated downloads (allow-list from lesson front matter only); `lib/video.ts` embeds (Bunny signed, `youtube:`, `loom:`).
- `app/learn/[course]/[lesson]/page.tsx` two-pane lesson (`?step=`), `app/learn/actions.ts` server actions, `components/lms/*` UI, `app/courses/[course]` public landing, `app/admin/progress` team view. Styles in `app/globals.css` (`.lms*`, `.syllabus`, `.quiz`, `.clanding`). Theme: all colours are CSS variables in `:root` (dark) and `:root[data-theme="light"]`; `components/ThemeToggle.tsx` (in `Topbar`) flips `data-theme` and saves it in `localStorage.theme`; an inline script in `app/layout.tsx` sets it before paint (saved choice, else system preference). Use variables, never hard-coded colours. Code blocks stay dark in both themes.
- `lib/cohort.ts` cohort facts, `lib/auth.ts` sessions, `lib/applications.ts` apply/accept/pay, `lib/email*.ts` Resend.

## Content
Lessons: `content/<course>/<n>-<slug>.mdx`, assets in `content/<course>/assets/`. Front matter: `title, day, type, order, videoId, status (draft|ready), objectives, quiz[{q,options,answer,explain}], passScore, checklist, github, assets[{title,file,kind,description}]`.
Status: Codex Days 1-7 and Claude Code Days 1-7 imported from Notion, all now `status: ready` (published 2026-12-09), each with a 5-question quiz. Codex Days 1-6 quizzes came from Notion; Claude Code Days 1-7 and Codex Day 7 quizzes were written by Claude from the lesson text and need human review. Prompt packs exist for Codex Days 1-7 and Claude Code Days 1, 3, 5, 6. Marketing and Scalable Engineering have no Notion content yet. Imports were not diffed against Notion; images are not imported; Mermaid stays as code.
Do not mark new content `ready` without the user's say-so.

## GitHub
Repo `aipe-labs-org1/aipe-landing-lms`, work branch `lms-daily-steps`, PR #41 (unmerged), base `main`. Epic #4, launch tracker #17, Notion import #40, Slack/onboarding automation #31. Update issues as work lands.

## Open items (update as they close)
- Real videos (all lessons currently show the placeholder); PDFs, skills, templates (user will provide later); human review and publishing of drafts; phone-layout and keyboard check; instructors and `learn` metadata in `course.json`; Razorpay webhook URL, DMARC, `www` redirect, #31 Slack automation, #1 dates, #12, #10, #20, #5.

## Working notes
- The user dislikes repeated questions. If an input truly blocks the work, ask once and say exactly what is needed; otherwise pick a sensible default, state it, and continue.
- Report outcomes faithfully (failures, skipped steps) and verify before claiming done.

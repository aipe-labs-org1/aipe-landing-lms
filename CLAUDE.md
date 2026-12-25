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
- Tests: `tests/*.test.ts` (unit, Slack/email with mocked HTTP, `content.test.ts`) plus `tests/integration.test.ts`, the apply → accept → pay → login → progress journey against a throwaway `aipe_test` database on the local Postgres (skipped if `npm run db:start` isn't running). `tests/setup/` lets Node load app modules (extensionless imports, `@/`, stubbed `next/headers`).
- Notion import: `node scripts/notion-to-lesson.mjs <file|-> --course <folder> --day <n> [--title ..] [--order n] [--dry]` (see `docs/notion-import.md`).

## Secrets and environments
- `.env.local` is the local DB. `.env.production.local` holds production values and is git-ignored (`.env*`). Never print, log or commit secret values; to check a URL, print only host and port.
- Vercel marks `DATABASE_URL` sensitive, so `vercel env pull` returns a masked value.
- `PLACEHOLDER_VIDEO_ID` is shown for every lesson without its own `videoId`. Set to `youtube:fl1DSmwQKKY` (official "What is Claude Code?" video) on Vercel production and preview and in `.env.local`; replace per lesson as real videos arrive.
- Production changes (migrations, env vars, deploys) need the user's go-ahead each time. Migration 006 was applied to production on 2026-12-09 at the user's request; 007 (Slack) was already applied to production (checked 2026-12-25).

## Cohort 1 path (14 days)
`/learn` home leads with the guided path; the four courses are a reference library. Defined in `content/cohort-1-path.json` (days, per-tool lesson ids, tasks, evidence fields, optional, source map), explained in `docs/cohort-path.md`, source map in `docs/cohort-path-source-map.md` (`npm run path:map`). Logic in `lib/path-logic.ts` (pure, tested in `tests/path.test.ts`), loading and storage in `lib/path.ts`, pages `app/learn/path/**`, team view `/admin/path`. Progress reuses `step_progress` with stand-in ids (`path/day-N`, `path/route`), no migration. Only `status: ready` lessons reach members; video, optional lessons and electives never block a day. Admins see draft lessons in the path with a Draft tag and a team-preview banner (`memberPath(id, { drafts })`), so the team can review the path before publishing. Days 4-6 use Scalable Engineering testing, secrets and CI/CD lessons (moved from Days 9-10, still optional there), per Hitesh's Dec 16 plan. Do not change brief outcomes without the user.

## Daily lesson model
Five steps per day, stored per member in `cohort.step_progress` (migration 006): `video`, `content`, `quiz`, `practical`, `github`. A day is complete when all its steps are done; `lesson_progress` is kept in sync.
- Quiz is graded on the server (answers never reach the client), pass is 80%, best score kept, a pass is never undone.
- Practical is a checklist from front matter; the GitHub step takes a github.com or gist link (soft warning if the owner differs from the onboarding username).
- Pure logic lives in `lib/steps.ts`, tested in `tests/steps.test.ts`.

## Code map
- `lib/path.ts` / `lib/path-logic.ts` Cohort 1 path (see above); `lib/content.ts` loads and validates MDX; `lib/sections.ts` splits `<Section name="practical">`; `lib/progress.ts` progress queries; `lib/assets.ts` and `app/learn/assets/[course]/[file]/route.ts` gated downloads (allow-list from lesson front matter only); `lib/video.ts` embeds (Bunny signed, `youtube:`, `loom:`).
- `app/learn/[course]/[lesson]/page.tsx` two-pane lesson (`?step=`), `app/learn/actions.ts` server actions, `components/lms/*` UI, `app/courses/[course]` public landing, `app/admin/progress` team view. Styles in `app/globals.css` (`.lms*`, `.syllabus`, `.quiz`, `.clanding`). Theme: all colours are CSS variables in `:root` (dark) and `:root[data-theme="light"]`; `components/ThemeToggle.tsx` (in `Topbar`) flips `data-theme` and saves it in `localStorage.theme`; an inline script in `app/layout.tsx` sets it before paint (saved choice, else system preference). Use variables, never hard-coded colours. Code blocks stay dark in both themes.
- Landing page `/`: hand-written `landing/index.html` served by `app/route.ts` (placeholders filled by `lib/landing.ts`). It is **light only, permanently**: its own self-contained CSS (paper/ink palette, Inter + JetBrains Mono, the same fonts as the LMS; never introduce another family), `color-scheme: light`, no theme toggle, ignores the OS dark preference. It has its own sticky header and footer (not `Topbar`). `next.config.ts` redirects www.aipelabs.com to the apex; `app/robots.ts` keeps member, admin and one-time-link pages out of search. The LMS keeps the dark/light toggle.
- Google sign-in (`docs/google-signin.md`): `lib/google-oauth.ts`, `app/auth/google/**`; button shows only when `GOOGLE_CLIENT_ID/SECRET` are set; non-members land on `/apply?from=google`. Live in production (Vercel `DATABASE_URL` is the Supabase pooler string). Test member `aipedemo1@aipelabs.com` (paid + onboarded, normal email-link/Google login; `scripts/seed-test-member.mjs`). No shared-password demo login exists. Merging to main does not always move aipelabs.com: run `vercel promote <deployment>` if production doesn't pick it up.
- Session-aware header: `components/Topbar.tsx` (async server component) reads the session itself, so every page shows Log in / Log out and the signed-in email; signed-in people without a paid seat see Apply. The static landing page swaps its Log in link via `/api/me`. `/login` shows a signed-in state for non-members instead of bouncing them through /learn to /apply.
- `lib/cohort.ts` cohort facts, `lib/auth.ts` sessions, `lib/applications.ts` apply/accept/pay/revoke, `lib/email*.ts` Resend.
- Slack (#31, migration 007; applied to production): pay-first, and the app never creates channels. The team's Slack workflow makes the private cohort channel per cohort (`SLACK_COHORT_CHANNEL_ID`, bot invited to it); general and Q&A are public default channels that auto-join in Slack. After payment (after the welcome email) `inviteToSlack` adds the member to the cohort channel, or marks them `pending` until the `team_join` event at `/api/slack/events`. Service `lib/slack.ts` (backoff, error hints), steps `lib/slack-flow.ts` (no DB, unit tested), DB wiring `lib/slack-onboarding.ts`. Per-member state in `applications.slack_*` columns (`slack_community_status` and `slack_channels` are legacy, unused). Admin: Slack panel (cohort channel status, Sync Slack), Retry invite / cohort channel, Revoke (cohort channel only). `SLACK_API_URL` points at a fake Slack locally. Test member: `scripts/seed-test-member.mjs <email> --application` adds a paid application row (excluded from seat counts, so the demo member is the 21st user) so Slack can be exercised. Setup in `docs/slack-setup.md`.

## Content
Lessons: `content/<course>/<n>-<slug>.mdx`, assets in `content/<course>/assets/`. Front matter: `title, day, type, order, videoId, status (draft|ready), objectives, quiz[{q,options,answer,explain}], passScore, checklist, github, assets[{title,file,kind,description}]`.
Status: Codex Days 1-7 and Claude Code Days 1-7 imported from Notion, all now `status: ready` (published 2026-12-09), each with a 5-question quiz. Codex Days 1-6 quizzes came from Notion; Claude Code Days 1-7 and Codex Day 7 quizzes were written by Claude from the lesson text and need human review. Prompt packs exist for Codex Days 1-7 and Claude Code Days 1, 3, 5, 6. Marketing for Founders comes from the Notion "90-Day Company Operator" curriculum (readable since 2026-12-17): course Day 1 = Notion Day 2 Markets, Customers & Pain (path Day 2), Day 3 = Notion Day 20 Landing Pages & Conversion (path Day 12), Day 6 = Notion Day 17 Channel Strategy (path Day 13), imported 2026-12-17 as `status: draft` with quizzes and the Day 1 checklist written by Claude (need human review); Marketing 2, 4, 5, 7 are still placeholder stubs. **Full Stack Engineering** (course `full-stack-engineering`, Notion "Full Stack Developer & Engineer", 42 days) is split in two: Notion Days 1-14 are the Full Stack Engineering course (one lesson per course day); Notion Days 15-42 are **Scalable Engineering (Advanced)**, two lessons per course day (`order` 1 and 2) because a course is capped at `COHORT.courseDays`. All 42 imported 2026-12-16 from a Notion Markdown export as `status: draft`; the quizzes (5 each) and any checklist the page lacked were written by Claude from the lesson text and need human review. The lessons are ScaleFlow-specific (Next.js, FastAPI, Terraform, managed containers), not Vercel + Supabase; the path uses them for Days 8-11 (see `content/cohort-1-path.json`) with the source-map note that a founder-sized adaptation is still wanted. Imports were not diffed against Notion; images are not imported; Mermaid stays as code.
Do not mark new content `ready` without the user's say-so.
`status: draft` hides a lesson from members (syllabus, lesson page, downloads, progress); admins can still open it from `/admin/content` with a "Draft preview" banner. On 2026-12-21 the user approved publishing every real draft: Claude Code Day 1 Welcome and Setup, Marketing 1, 3 and 6, and all 42 Full Stack Engineering and Scalable Engineering lessons are now `ready` (their Claude-written quizzes and checklists still want human review). Drafts now are only the six "Lesson in progress" stubs: Claude Code and Codex Day 7 Demo, and Marketing 2, 4, 5 and 7. Course pages show `COHORT.courseDays` and "lessons for N so far"; the total duration shows only when every lesson has a `duration`.

## GitHub and workflow
Repo `aipe-labs-org1/aipe-landing-lms`, base branch `main`. Epic #4, launch tracker #17, Notion import #40, Slack/onboarding automation #31. PRs #41, #42, #43 merged; landing redesign PR open.

**For every piece of major work:**
1. Start from a clean, current `main`: `git fetch origin`, then branch from `origin/main` (rebase an existing branch onto it). Carry over uncommitted changes with stash if needed.
2. Create a local branch (`git checkout -b <topic> origin/main`); never commit to `main` directly.
3. Run `npm run typecheck`, `npm test`, `npm run content:check`, `npm run build`. Commit and push all changes for the work (not unrelated untracked files such as editor workspace files), open a PR, and reference the GitHub issue (`Refs #n` / `Closes #n`) and comment on it so it is tagged.
4. Merge the PR (squash) unless the user asks to wait for review. Then update issues and the matching sections of this file.

Production changes (migrations, env vars, deploys) still need the user's go-ahead each time; merging to `main` is not a production migration.

## Open items (update as they close)
- Real videos (all lessons currently show the placeholder); PDFs, skills, templates (user will provide later); human review and publishing of drafts; phone-layout and keyboard check; instructors and `learn` metadata in `course.json`; Razorpay webhook URL, DMARC, `www` redirect, #31 Slack automation, #1 dates, #12, #10, #20, #5.

## Working notes
- The user dislikes repeated questions. If an input truly blocks the work, ask once and say exactly what is needed; otherwise pick a sensible default, state it, and continue.
- Report outcomes faithfully (failures, skipped steps) and verify before claiming done.

# AIPE Landing + LMS (`aipe-landing-lms`)

The website and learning platform for **AIPE Labs Cohort 1**: a 14-day, India-only cohort where builders ship a real product with Claude Code and Codex. Formerly `aipe-labs-landing-page`.

**Purpose:** take a visitor from the landing page to a paid, onboarded member working through lessons, with the team reviewing every application along the way. Strategy, curriculum, ideas, skills, prompts and agents live in the sibling repo [`aipe-labs-repo`](https://github.com/aipe-labs-org1/aipe-labs-repo).

## How it works

```text
Visitor ─► / (landing) ─► /apply ─► team reviews in /admin ─► emailed /pay/<token> ─► Razorpay
                                                                                        │
Member ◄─ /learn (courses, progress, toolkit) ◄─ /onboarding (once) ◄─ magic-link login ◄┘
```

| Part | Tech | Notes |
|---|---|---|
| Web app + backend | Next.js 16 (App Router), React 19, TypeScript | pages, server actions and API routes in one process, deployed on Vercel |
| Database | PostgreSQL (Supabase in production) via `postgres` | one `cohort` schema; SQL migrations in `db/migrations/`; row-level security on, no policies |
| Auth | Email magic links, hashed tokens and sessions in Postgres | only paid members and the team (`ADMIN_EMAILS`) can log in |
| Payments | Razorpay Checkout + webhook | one idempotent fulfilment path, seat cap enforced under a lock |
| Email | Resend over HTTP, with retries and idempotency keys (printed to the server log in local dev when no key is set) | every send logged as `email_sent:*` / `email_failed:*`; failed ones can be re-sent from `/admin`; bounces tracked by webhook |
| Lessons | MDX files in `content/<course>/` read from disk | text, plus video via Bunny (signed), Loom or YouTube |
| Toolkit | Files in `toolkit/` listed in `manifest.json` | member-only downloads of skills, prompts and agents |
| Landing page | Hand-written `landing/index.html`, dates filled from `lib/cohort.ts` | |

Key code: `lib/cohort.ts` (cohort facts), `lib/auth.ts` (sessions and gates), `lib/applications.ts` (apply, accept, pay), `lib/content.ts` (lessons), `app/` (routes).

## How to interact with it

| You are | Do this |
|---|---|
| **Applicant** | Apply at `/apply`; if accepted you get a payment link by email |
| **Member** | Log in at `/login`, finish `/onboarding` once, then use `/learn` and `/learn/toolkit` |
| **Team** | Log in with an `ADMIN_EMAILS` address: review applications at `/admin/applications`, see onboarding answers, progress and the content tracker under `/admin/*` |
| **Content author** | Add lessons as MDX in `content/<course>/` ([format below](#writing-lessons)); add downloads to `toolkit/` ([guide](toolkit/README.md)) |
| **Developer** | Follow **[docs/local-setup.md](docs/local-setup.md)** to clone, run with a local database and seeded test users |

Quick start (details in the setup guide):

```bash
git clone https://github.com/aipe-labs-org1/aipe-landing-lms.git && cd aipe-landing-lms
npm install && npm run db:start && npm run db:seed && npm run local:start
```

## Routes

| Path | What |
|---|---|
| `/` | Landing page. Hand-written HTML in `landing/index.html`; `{{START}}` / `{{DEADLINE_NOTE}}` are filled from `lib/cohort.ts` |
| `/apply` | Application form → `applications` table. Waitlist once 20 seats are paid or the deadline passes |
| `/admin/applications` | Team only. Accept / reject, seat counts, 36h-overdue highlight, per-application log |
| `/admin/progress` | Team only. Lessons completed per member per course |
| `/pay/<token>` | Accepted applicant pays ₹4,999 with Razorpay Checkout |
| `/login` | Email magic link (paid members and team only) |
| `/onboarding` | Two-minute set-up form every paid member fills in once (GitHub username, background, tool, stack, product idea). `/learn` redirects here until done |
| `/learn` | LMS home. Paid, onboarded members only; team can preview. Shows the member's current day of the Cohort 1 path, the next required action and progress, then the four courses as a reference library. `/learn/path` lists the 14 days, `/learn/path/<day>` is one day (lesson, tasks, evidence). `/learn/<course>` is the course page, `/learn/<course>/<lesson>?step=` the two-pane lesson (video, lesson, quiz, practical work, GitHub update) with a progress bar. `/learn/start` explains how it works |
| `/courses/<course>` | Public course page: outline and what you'll learn, no lesson content. Applying is the way in |
| `/learn/toolkit` | Skills, prompts and agents to download. Files and manifest in `toolkit/` |
| `/admin/onboarding`, `/admin/content` | Team only. Onboarding answers; content tracker (classification, drafts, unrecorded videos) |
| `/admin/path` | Team only. Cohort 1 path: Day 1-14 source map (lessons, Notion source, gaps, owner), where each member is, and the evidence to review |

## Local development

Full guide: **[docs/local-setup.md](docs/local-setup.md)**. Commands: `npm run db:start | db:seed | db:reset`, `npm run local:start | local:stop | local -- logs`, `npm test`, `npm run typecheck`. Seeded logins are listed in the guide. Without `RESEND_API_KEY`, emails (login and payment links) are printed to the server log.

### Production: Supabase

Production runs on Supabase Postgres. Local Postgres is plain Postgres, which is enough because the app only uses SQL (no Supabase auth or storage).

- `DATABASE_URL` on Vercel: the **transaction pooler** string (port 6543). The client already uses `prepare: false` for it.
- Run migrations from your machine against the **direct** connection (port 5432): `DATABASE_URL="postgres://…:5432/postgres" npm run db:migrate`.
- All tables are in the `cohort` schema, with row-level security on and no policies, so the Supabase REST API can't read them.

## Environment variables

All listed in `.env.example`. Set them in Vercel → Project → Settings → Environment Variables. None are committed.

| Var | Needed for |
|---|---|
| `APP_URL` | Links in emails. `https://aipelabs.com` in production |
| `DATABASE_URL` | Everything except the landing page. Use the pooled connection string |
| `ADMIN_EMAILS` | Comma-separated team emails: `/admin` access and new-application alerts |
| `RESEND_API_KEY`, `EMAIL_FROM` | Sending email. `EMAIL_FROM` must be on a domain verified in Resend. Missing in production = every send fails (logged, visible in `/admin`) |
| `EMAIL_REPLY_TO` | Reply-to on every email. An inbox the team reads |
| `RESEND_WEBHOOK_SECRET` | Webhook at `<APP_URL>/api/resend/webhook`, events `email.delivered`, `email.bounced`, `email.complained`. Bounces show in `/admin/applications` → Email problems |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` | Creating orders and verifying Checkout signatures |
| `RAZORPAY_WEBHOOK_SECRET` | Webhook at `<APP_URL>/api/razorpay/webhook`, events `payment.captured` and `order.paid` |
| `BUNNY_LIBRARY_ID`, `BUNNY_TOKEN_KEY` | Signed video embeds. Turn on token authentication in the Bunny Stream library |
| `PLACEHOLDER_VIDEO_ID` | Optional. Shown for every lesson with no `videoId` of its own (`youtube:<id>`, `loom:<id>` or a Bunny id) |
| `SLACK_INVITE_URL` | Workspace invite link, sent in the welcome email after payment |
| `SLACK_BOT_TOKEN` | Optional. Adds paid members to the private cohort channel automatically. See [docs/slack-setup.md](docs/slack-setup.md) |
| `SLACK_SIGNING_SECRET` | Slack events at `<APP_URL>/api/slack/events` (`team_join`): adds members who join the workspace after paying |
| `SLACK_COHORT_CHANNEL_ID` | Id of the private cohort channel (made by the team's Slack workflow, one per cohort; the bot must be invited to it). The app never creates channels. The general and Q&A channels auto-join in Slack |
| `SLACK_TEAM_ID` | Optional. Workspace id (`T…`): channel links in admin, and needed with `SLACK_ADMIN_TOKEN` |
| `SLACK_ADMIN_TOKEN` | Optional, Enterprise Grid only: org-admin user token for API workspace invites (`admin.users.invite`). Without it, new people join via `SLACK_INVITE_URL` |
| `SLACK_API_URL` | Local testing only: point the app at a fake Slack API. Leave unset in Vercel |

## Database

All tables live in the `cohort` schema, so the app can share a database (e.g. Supabase) with other apps. SQL migrations live in `db/migrations/` and run in order with `npm run db:migrate` (tracked in `cohort.schema_migrations`; unqualified names in migration files land in `cohort`). Never edit an applied migration; add a new file.

Useful queries:

```sql
-- Seats
select status, count(*) from cohort.applications where cohort = 'cohort-1' group by status;

-- Everything that happened to one applicant
select e.created_at, e.action, e.actor, e.detail
from cohort.application_events e join cohort.applications a on a.id = e.application_id
where a.email = 'someone@example.com' order by e.created_at;
```

## The Cohort 1 path

The 14-day guided path is defined in `content/cohort-1-path.json` and explained in `docs/cohort-path.md`; the Day 1-14 source map is `docs/cohort-path-source-map.md` (`npm run path:map`). Each day has an outcome, the lessons to read (per tool: Claude Code or Codex), outcome tasks and the evidence a member submits. Existing lessons are reused by id and their progress counts.

## Writing lessons

One file per lesson: `content/<course>/<day>-<slug>.mdx`. The day comes from the file name.

```mdx
---
title: "Hooks"
order: 1            # position within the day (default 1)
type: text          # or video
videoId: ""         # Bunny Stream GUID, "loom:<id>" or "youtube:<id>" (Loom/YouTube are not protected)
duration: "20 min"
category: build     # setup | concepts | build | deploy | launch | demo (shown in /admin/content)
stack: any          # vercel-supabase | firebase-gcp | any
status: ready       # draft while still being written or recorded
---

Lesson text in Markdown. Code blocks get highlighting and a copy button.

<BuildTask>What to build today.</BuildTask>

<DoneWhen>
- Checkable outcome
</DoneWhen>
```

Also available: `<Note>` and `<Warning>`. Course titles and day-7 outcomes are in `content/<course>/course.json`.

Each day can also carry a quiz, practical work with a checklist, a GitHub update and downloadable files, and
content can be imported from Notion. See **[docs/notion-import.md](docs/notion-import.md)** for the full lesson format and the importer.

## How the flow works

1. **Apply.** Same email again updates the existing application.
2. **Accept** (admin). Sets a 72h payment window and emails a `/pay/<token>` link. Blocked when paid + held seats reach 20. Unpaid acceptances expire on the next page load after the deadline and free the seat.
3. **Pay.** The server creates a Razorpay order. Access is granted only after the Checkout signature verifies or the webhook arrives; both paths call the same idempotent fulfilment, under a lock, so no double enrolment and no 21st seat. The payer is logged in on the spot and gets a welcome email with a 7-day login link.
4. **Onboard.** First login sends the member to `/onboarding`; answers go to `cohort.onboarding` (migration 004). Then `/learn/start`.
5. **Email.** Every email an application triggers is logged in `application_events` as `email_sent:<kind>` or `email_failed:<kind>` (kinds: `received`, `team_alert`, `payment_link`, `rejection`, `welcome`). A failed send never blocks the flow: `sendEmail` retries 429/5xx/network errors twice with the same idempotency key, then gives up and the row appears under **Email problems** with a **Resend** button. Received, team alert and welcome use a fixed key per application, so Resend drops duplicates within 24h. Run `npm run db:migrate` (migration 005) before deploying this version.
6. **Learn.** `/learn/*` checks for a paid enrollment and a completed onboarding on every request. Run `npm run db:migrate` before deploying this version (migration 006 adds the per-step progress table).

## Social card

`public/og.png` is a screenshot of `scripts/og.html` at 1200×630. When the start date changes, replace `__START__`, screenshot it again, and commit the PNG.

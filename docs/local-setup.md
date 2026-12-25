# Run the app locally

How to clone `aipe-landing-lms` and run the whole thing (landing page, apply form, admin, onboarding, LMS) on your machine with a throwaway database. About 5 minutes.

## What you need

| Tool | Version | Why |
|---|---|---|
| Git | any | clone |
| Node.js | 22.18 or newer (20+ runs the app, but `npm test` needs 22.18+) | the app and the scripts |
| PostgreSQL | 15 or newer | the local database. macOS: `brew install postgresql@17`. Ubuntu/Debian: `sudo apt install postgresql-17` (you don't need it running as a service) |
| Docker (optional) | any | alternative to installing PostgreSQL |

Windows: the `npm run db` script expects Unix-style PostgreSQL paths, so use Docker (below) or WSL.

## 1. Clone and install

```bash
git clone https://github.com/aipe-labs-org1/aipe-landing-lms.git
cd aipe-landing-lms
npm install
```

## 2. Start the local database

```bash
npm run db:start
```

This starts a private PostgreSQL on port **54322** (data in `.local/pgdata`, gitignored), creates the `aipe` database, applies every migration in `db/migrations/`, and writes `.env.local` for you if you don't have one. It never touches a system Postgres on 5432.

Using Docker instead?

```bash
docker compose up -d
cp .env.example .env.local        # DATABASE_URL already points at port 54322
npm run db:migrate
```

## 3. Load test data

```bash
npm run db:seed
```

Creates applicants in every state, two paid members and an admin. Safe to re-run. It refuses to run against a database that isn't local.

## 4. Start the app

```bash
npm run local:start
```

Opens at <http://localhost:3000>. Stop it with `npm run local:stop`; `npm run local -- logs` shows the server log. For live logs in your terminal, use `npm run dev` instead.

## 5. Log in

There is no real email locally. Request a login link at <http://localhost:3000/login>, then copy it from the server log:

```bash
npm run local -- logs
```

Open the `/auth/verify?token=…` link and click the button.

| Email | Who | What to try |
|---|---|---|
| `admin@seed.test` | Team | `/admin/applications` (accept, reject), `/admin/onboarding`, `/admin/content`, `/admin/progress`. Previews the LMS |
| `meera@seed.test` | Paid, onboarded | `/learn`: courses, lessons, progress, `/learn/toolkit` |
| `dev@seed.test` | Paid, not onboarded | `/learn` redirects to `/onboarding`; submit it and you land on `/learn/start` |
| `asha@`, `wendy@`, `ravi@`, `olga@seed.test` | Applicants (submitted, waitlist, rejected, expired) | Review them as admin |
| `ben@seed.test` | Accepted, not paid | `/pay/test-pay-token` (needs Razorpay test keys, see below) |

Also try the public flow: `/apply` with any new email, then accept it as admin.

## Reset and stop

```bash
npm run db:reset      # drop everything, re-migrate, re-seed (clean slate)
npm run db -- psql    # open a SQL prompt on the local database
npm run db -- stop    # stop Postgres
npm run local:stop    # stop the app
```

## Optional services

All optional locally; without them the app still runs.

| To test | Add to `.env.local` |
|---|---|
| Real emails | `RESEND_API_KEY`, `EMAIL_FROM`, `EMAIL_REPLY_TO` (otherwise emails print to the server log). Failed sends show under `/admin/applications` → Email problems |
| Email delivery webhook | `RESEND_WEBHOOK_SECRET`; point a Resend webhook (or a tunnel) at `/api/resend/webhook` |
| Payment | Razorpay **test** keys: `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` |
| Protected video | `BUNNY_LIBRARY_ID`, `BUNNY_TOKEN_KEY`. Loom (`loom:<id>`) and YouTube (`youtube:<id>`) lessons work without keys |
| Welcome-email Slack link | `SLACK_INVITE_URL` |
| Slack channel automation | `SLACK_BOT_TOKEN`, `SLACK_SIGNING_SECRET` (and `SLACK_COHORT_CHANNEL_ID` for that workspace's private cohort channel) from a Slack app in a **test** workspace, never the production one. Or `SLACK_API_URL` pointing at a fake Slack. See [slack-setup.md](slack-setup.md#test-locally) |

Restart the app after changing `.env.local`.

## Checks before you push

```bash
npm test             # unit tests
npm run typecheck    # TypeScript
npm run build        # production build
```

## Troubleshooting

| Problem | Fix |
|---|---|
| `PostgreSQL binaries not found` | Install PostgreSQL (table above) or set `PG_BIN=/path/to/postgres/bin` |
| Port 54322 in use | `LOCAL_PG_PORT=54330 npm run db:start`, and set the same port in `DATABASE_URL` in `.env.local` |
| Port 3000 in use | `npm run local:start -- --port 3001` |
| `/learn` errors with "relation cohort.onboarding does not exist" | Migrations didn't run: `npm run db:migrate` |
| Seeded login does nothing | The link is in `npm run local -- logs`, not your inbox |
| Want to start over completely | `npm run db -- stop`, delete `.local/`, then `npm run db:start` |

## Deploying

Production is Vercel + Supabase Postgres. See the README for environment variables and the Supabase connection strings.

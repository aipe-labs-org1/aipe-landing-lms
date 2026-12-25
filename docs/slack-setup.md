# Slack onboarding (#31)

## What happens

Pay-first: nothing Slack-related happens on approval, so unpaid applicants never see a cohort channel.

```
Apply → team accepts in /admin → payment link email → pays → payment verified (Checkout signature or webhook)
  → LMS account + enrollment created (same transaction as the payment)
  → welcome email: magic login link (→ /onboarding → /learn) + workspace invite link
  → Slack: in the workspace? add to the private cohort channel (SLACK_COHORT_CHANNEL_ID)
           not yet?           Enterprise Grid: API workspace invite; otherwise: the invite link, and the
                              team_join event adds them the moment they join with the email they paid with
```

The email goes first and Slack never throws, so a Slack outage can't block payment, the LMS account or the email. The app never creates or edits channels. Code: `lib/slack.ts` (Slack Web API service), `lib/slack-flow.ts` (per-member steps, no database), `lib/slack-onboarding.ts` (wired to Postgres), `app/api/slack/events/route.ts` (team_join).

### Per-member status (`cohort.applications`, migration 007)

| Column | Values |
|---|---|
| `slack_invite_status` | `pending` not in the workspace yet, has the invite link · `invited` API workspace invite sent, not accepted · `joined` in the workspace **and** the cohort channel · `failed` see `slack_error` |
| `slack_cohort_status` | `added`, `already` (was in it), `failed`, `removed` (after a refund). `slack_community_status` is a legacy column, no longer written |
| `slack_user_id`, `slack_last_attempt_at`, `slack_error` | Slack user, last try, and an error that says what to do |

Nobody is marked `joined` because an invitation was sent; only once Slack confirms the cohort channel membership. Every attempt is also logged in `cohort.application_events`: `onboard_slack` (attempt), `slack_invited`, `slack_invite_fallback`, `slack_pending`, `slack_channel_added`, `slack_added`, `slack_failed` (with the step and error), `slack_removed`.

### Channels

- **Cohort (private), one per cohort**: created by the team's Slack workflow when a cohort is set up, not by the app. Put its id (`C…` or `G…`, from *channel details → About* in Slack) in `SLACK_COHORT_CHANNEL_ID` and run `/invite @<bot>` in it, because the bot has to be a member to add people. A new cohort means a new channel and a new id. Without the id, onboarding fails with a message that says so, and nobody is marked joined.
- **General and Q&A (public)**: set as default channels in Slack, so everyone who joins the workspace is added automatically. The app does nothing with them. Refunded members stay in them as alumni.
- `cohort.slack_channels` (migration 007) is no longer used.

### Retries and failures

Slack calls retry with exponential backoff (1s, 2s, 4s) on rate limits (honouring `Retry-After`), 5xx and network errors, and never on errors like `missing_scope`. Everything is idempotent: a channel is never created twice, "already in channel" counts as success, and an API workspace invite is sent at most once.

### Admin (`/admin/applications`)

- **Cohort setup: Slack** panel: the cohort channel, whether the bot can see it, live member count, link, and **Sync Slack** (retries every paid member not yet joined).
- Each paid member: invite status, community and cohort channel status, Slack user id, last attempt, failure reason, and **Retry Slack invite**, **Retry cohort channel**. Tab **Not in Slack**.
- **Refunded? → Revoke access**: removes the LMS login (enrollment `refunded`, sessions deleted), frees the seat and removes them from the **cohort** channel only; they stay in the workspace and the public channels as alumni. Safe to repeat (**Retry Slack removal**). Do the refund itself in Razorpay.

All of it sits behind `requireAdmin` (`ADMIN_EMAILS`); everyone else gets a 404.

## Invitation strategy

Slack only lets apps invite a new person to a workspace (`admin.users.invite`) on **Enterprise Grid**, with an org-admin user token. AIPE Labs isn't on Grid, so:

- **Chosen: invite link + bot.** The welcome email carries `SLACK_INVITE_URL`, a workspace invite link (not a channel link: a channel link doesn't give workspace membership). Once they join with the same email, the `team_join` event adds them to the cohort channel. If they join with a different email, add that address to Slack's profile or use Sync after fixing it.
- If the workspace ever moves to Grid, set `SLACK_ADMIN_TOKEN` and `SLACK_TEAM_ID`: the app then sends API invites with the cohort channel pre-selected, and falls back to the link automatically if Slack says the token or plan can't do it.

## Set up (about 15 minutes)

1. Slack → *Invite people to AIPE Labs* → **Copy invite link** → *Edit link settings* → **Never expires**. Put it in `SLACK_INVITE_URL`.
2. https://api.slack.com/apps → **Create New App** → From scratch → pick the workspace (a **test** workspace first).
3. **OAuth & Permissions** → Bot Token Scopes:

   | Scope | Why |
   |---|---|
   | `channels:read` | channel member counts |
   | `channels:write.invites` | add members to channels |
   | `users:read`, `users:read.email` | look members up by email |
   | `groups:read`, `groups:write.invites` | the cohort channel is private |

4. **Install to Workspace**. Copy the *Bot User OAuth Token* (`xoxb-…`) into `SLACK_BOT_TOKEN`.
5. **Basic Information** → *Signing Secret* → `SLACK_SIGNING_SECRET`.
6. Vercel → project `aipe3/aipe-landing-lms` → Settings → Environment Variables, for **Production** and **Preview**: `SLACK_BOT_TOKEN`, `SLACK_SIGNING_SECRET`, `SLACK_INVITE_URL`, `SLACK_COHORT_CHANNEL_ID` (the private cohort channel), `SLACK_TEAM_ID` (optional). Use the test workspace's token and channel id on Preview if you want previews to stay out of the real workspace. Redeploy.
7. Run migration 007 on the database (`npm run db:migrate`; production with the team's go-ahead).
8. Run the Slack workflow that creates the private cohort channel, then `/invite @<your app>` in it and copy its id into `SLACK_COHORT_CHANNEL_ID`. In Slack, make the general and Q&A channels default channels so new members join them automatically.
9. **Event Subscriptions** → On → Request URL `https://aipelabs.com/api/slack/events` (Slack checks it right away, so it must be deployed with the signing secret). *Subscribe to bot events* → `team_join` → Save, and reinstall if Slack asks.
10. `/admin/applications` → the Slack panel should show the cohort channel as *Connected* with a member count.

Tokens live only in server env vars: they are sent in the `Authorization` header and never logged, returned or shown in admin.

## Test locally

- Unit tests: `npm test` (`tests/slack.test.ts` mocks the Slack API; it never calls Slack).
- Against a fake Slack: run any small HTTP server that answers `/api/<method>` like Slack, set `SLACK_API_URL=http://127.0.0.1:<port>/api` and `SLACK_BOT_TOKEN=xoxb-fake`, then pay locally.
- Against a real **test** workspace (never the production one): steps 2–5 above in the test workspace, `SLACK_COHORT_CHANNEL_ID` set to a private channel in that workspace, and a tunnel (e.g. `cloudflared`) for the events URL.

## Test end to end on production

Without a payment: `node --env-file=.env.production.local scripts/seed-test-member.mjs aipedemo1@aipelabs.com --application` adds the test member with a paid application row (a test row that doesn't count toward the 20 seats, so the demo member is an extra user). Make sure that email exists in the Slack workspace, then in `/admin/applications` use **Retry Slack invite** on that row. Expect: in the private cohort channel, and *Slack: in the cohort channel* in admin. **Revoke** takes them out again.

With a payment, as below.

Razorpay test payment with an email that is **not** in the workspace yet:
1. Pay → welcome email arrives with the login link and the invite link; admin shows *not in the workspace yet*.
2. Join the workspace with that email → within seconds admin shows *in the cohort channel*, and the person is in it (and in the public channels through Slack's defaults).
3. Revoke → gone from the cohort channel, still in the public channels, can't log in.

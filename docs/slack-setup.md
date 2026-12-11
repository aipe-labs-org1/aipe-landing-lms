# Slack onboarding (#31)

## What happens

Pay-first: nothing Slack-related happens on approval, so unpaid applicants never see a cohort channel.

```
Apply → team accepts in /admin → payment link email → pays → payment verified (Checkout signature or webhook)
  → LMS account + enrollment created (same transaction as the payment)
  → welcome email: magic login link (→ /onboarding → /learn) + workspace invite link
  → Slack: in the workspace? add to the community channel and #aipelabs-cohort-NN
           not yet?           Enterprise Grid: API workspace invite; otherwise: the invite link, and the
                              team_join event adds them the moment they join with the email they paid with
```

The email goes first and Slack never throws, so a Slack outage can't block payment, the LMS account or the email. Code: `lib/slack.ts` (Slack Web API service), `lib/slack-flow.ts` (per-member steps, no database), `lib/slack-onboarding.ts` (wired to Postgres), `app/api/slack/events/route.ts` (team_join).

### Per-member status (`cohort.applications`, migration 007)

| Column | Values |
|---|---|
| `slack_invite_status` | `pending` not in the workspace yet, has the invite link · `invited` API workspace invite sent, not accepted · `joined` in the workspace **and** both channels · `failed` see `slack_error` |
| `slack_community_status`, `slack_cohort_status` | `added`, `already` (was in it), `failed`, `removed` (cohort only, after a refund) |
| `slack_user_id`, `slack_last_attempt_at`, `slack_error` | Slack user, last try, and an error that says what to do |

Nobody is marked `joined` because an invitation was sent; only once Slack confirms both channel memberships. Every attempt is also logged in `cohort.application_events`: `onboard_slack` (attempt), `slack_invited`, `slack_invite_fallback`, `slack_pending`, `slack_channel_added`, `slack_added`, `slack_failed` (with the step and error), `slack_removed`.

### Channels

- **Community**: the existing channel in `SLACK_COMMUNITY_CHANNEL_ID` (AIPE Labs: `C0BQYNR3QLQ`). The bot joins it if it's public; its name and topic are never changed. Without the id, the app finds or creates `#aipelabs-community`.
- **Cohort**: `#aipelabs-cohort-NN` from the cohort id in `lib/cohort.ts` (`cohort-1` → `aipelabs-cohort-01`, `cohort-10` → `aipelabs-cohort-10`). Created on first need (the first payment of the cohort, or the admin button), looked up by name first so it's never duplicated, with a topic and a pinned welcome (kickoff, course link, guidelines). Ids are stored in `cohort.slack_channels`. A new cohort is a new `COHORT.id`, so its channel is created the same way.

### Retries and failures

Slack calls retry with exponential backoff (1s, 2s, 4s) on rate limits (honouring `Retry-After`), 5xx and network errors, and never on errors like `missing_scope`. Everything is idempotent: a channel is never created twice, "already in channel" counts as success, and an API workspace invite is sent at most once.

### Admin (`/admin/applications`)

- **Cohort setup: Slack** panel: each channel, whether it exists, live member count, link, **Create / repair channels**, and **Sync Slack** (retries every paid member not yet joined).
- Each paid member: invite status, community and cohort channel status, Slack user id, last attempt, failure reason, and **Retry Slack invite**, **Retry community channel**, **Retry cohort channel**. Tab **Not in Slack**.
- **Refunded? → Revoke access**: removes the LMS login (enrollment `refunded`, sessions deleted), frees the seat and removes them from the **cohort** channel only; they stay in the workspace and the community channel as alumni. Safe to repeat (**Retry Slack removal**). Do the refund itself in Razorpay.

All of it sits behind `requireAdmin` (`ADMIN_EMAILS`); everyone else gets a 404.

## Invitation strategy

Slack only lets apps invite a new person to a workspace (`admin.users.invite`) on **Enterprise Grid**, with an org-admin user token. AIPE Labs isn't on Grid, so:

- **Chosen: invite link + bot.** The welcome email carries `SLACK_INVITE_URL`, a workspace invite link (not a channel link: a channel link doesn't give workspace membership). Once they join with the same email, the `team_join` event adds them to both channels. If they join with a different email, add that address to Slack's profile or use Sync after fixing it.
- If the workspace ever moves to Grid, set `SLACK_ADMIN_TOKEN` and `SLACK_TEAM_ID`: the app then sends API invites with both channels pre-selected, and falls back to the link automatically if Slack says the token or plan can't do it.

## Set up (about 15 minutes)

1. Slack → *Invite people to AIPE Labs* → **Copy invite link** → *Edit link settings* → **Never expires**. Put it in `SLACK_INVITE_URL`.
2. https://api.slack.com/apps → **Create New App** → From scratch → pick the workspace (a **test** workspace first).
3. **OAuth & Permissions** → Bot Token Scopes:

   | Scope | Why |
   |---|---|
   | `channels:read` | find channels by name, member counts |
   | `channels:manage` | create the cohort channel, remove refunded members |
   | `channels:join` | join the community channel |
   | `channels:write.invites` | add members to channels |
   | `channels:write.topic` | set the cohort channel topic |
   | `chat:write`, `pins:write` | post and pin the welcome |
   | `users:read`, `users:read.email` | look members up by email |
   | `groups:read`, `groups:write`, `groups:write.invites` | only if the community channel is private |

4. **Install to Workspace**. Copy the *Bot User OAuth Token* (`xoxb-…`) into `SLACK_BOT_TOKEN`.
5. **Basic Information** → *Signing Secret* → `SLACK_SIGNING_SECRET`.
6. Vercel → project `aipe3/aipe-landing-lms` → Settings → Environment Variables, for **Production** and **Preview**: `SLACK_BOT_TOKEN`, `SLACK_SIGNING_SECRET`, `SLACK_INVITE_URL`, `SLACK_COMMUNITY_CHANNEL_ID=C0BQYNR3QLQ`, `SLACK_TEAM_ID` (optional). Use the test workspace's token and channel id on Preview if you want previews to stay out of the real workspace. Redeploy.
7. Run migration 007 on the database (`npm run db:migrate`; production with the team's go-ahead).
8. If `C0BQYNR3QLQ` is private, run `/invite @<your app>` in it.
9. **Event Subscriptions** → On → Request URL `https://aipelabs.com/api/slack/events` (Slack checks it right away, so it must be deployed with the signing secret). *Subscribe to bot events* → `team_join` → Save, and reinstall if Slack asks.
10. `/admin/applications` → **Create / repair channels**. Both channels should show *Created* with a member count.

Tokens live only in server env vars: they are sent in the `Authorization` header and never logged, returned or shown in admin.

## Test locally

- Unit tests: `npm test` (`tests/slack.test.ts` mocks the Slack API; it never calls Slack).
- Against a fake Slack: run any small HTTP server that answers `/api/<method>` like Slack, set `SLACK_API_URL=http://127.0.0.1:<port>/api` and `SLACK_BOT_TOKEN=xoxb-fake`, then pay locally.
- Against a real **test** workspace (never the production one): steps 2–5 above in the test workspace, `SLACK_COMMUNITY_CHANNEL_ID` set to that workspace's channel, and a tunnel (e.g. `cloudflared`) for the events URL.

## Test end to end on production

Razorpay test payment with an email that is **not** in the workspace yet:
1. Pay → welcome email arrives with the login link and the invite link; admin shows *not in the workspace yet*.
2. Join the workspace with that email → within seconds admin shows *in both channels*, and the person is in both.
3. Revoke → gone from the cohort channel, still in the community channel, can't log in.

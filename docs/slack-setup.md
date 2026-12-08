# Slack onboarding (#31)

What happens when someone pays (pay-first: nothing Slack-related happens on approval):

1. **Welcome email** (Resend): LMS login link (lands on `/onboarding`, then `/learn`) and the workspace invite link `SLACK_INVITE_URL`.
2. **Slack channels**: if their email is already in the workspace, the bot adds them to `#aipelabs-community` and `#aipelabs-cohort-NN` (from the cohort id: `cohort-1` → `aipelabs-cohort-01`). If not, they're marked *not in Slack yet*, and are added automatically when they join with that email (`team_join` event).

Each step is logged in `cohort.application_events` (`email_sent:welcome`, `slack_added`, `slack_pending`, `slack_failed`, `slack_removed`), never blocks the other, and is safe to repeat.

`/admin/applications` shows Slack status on paid rows, a **Not in Slack** tab, **Retry Slack** per member, and a Slack panel with **Create channels** and **Sync Slack** (retries everyone not yet in). **Refunded? → Revoke access** removes the LMS login and sessions, frees the seat, and removes them from the cohort channel (they stay in the community channel). Do the refund itself in Razorpay.

## Why the invite link and not an API invite

Slack only lets apps invite a new person to a workspace (`admin.users.invite`) on Enterprise Grid. On Free/Pro/Business+ the person joins with the shared invite link, and the bot adds them to channels. Without `SLACK_BOT_TOKEN` the app still works: the email carries the link and the team adds people to channels by hand.

## Set up (about 10 minutes)

1. Slack → *Workspace settings* → **Invite people** → create a link that **never expires**. Put it in `SLACK_INVITE_URL`.
2. https://api.slack.com/apps → **Create New App** → From scratch → pick the AIPE Labs workspace (use a test workspace first).
3. **OAuth & Permissions** → Bot Token Scopes:
   `channels:read`, `channels:manage`, `channels:join`, `channels:write.invites`, `channels:write.topic`, `chat:write`, `pins:write`, `users:read`, `users:read.email`
4. **Install to Workspace**. Copy the *Bot User OAuth Token* (`xoxb-…`) into `SLACK_BOT_TOKEN`.
5. **Basic Information** → *Signing Secret* → `SLACK_SIGNING_SECRET`.
6. Deploy with both vars set (Vercel → Production and Preview), and run `npm run db:migrate` (adds `007_slack_onboarding.sql`).
7. **Event Subscriptions** → On → Request URL `https://aipelabs.com/api/slack/events` (Slack checks it immediately; it must be deployed). *Subscribe to bot events* → `team_join` → Save, then reinstall if Slack asks.
8. `/admin/applications` → Slack panel → **Create channels**. It creates or finds `#aipelabs-community` and `#aipelabs-cohort-01`, sets the topic and pins a welcome in each new one. If `#aipelabs-community` already exists, the bot joins it.

Channels are public so the bot can find and join them. When a cohort ends, keep its channel (alumni stay in the community channel); archive by hand if you want.

## Test end to end

Use a Razorpay test payment with an email that is **not** in the workspace yet:
1. Pay → welcome email arrives with the invite link; admin row shows *Not in Slack workspace yet*.
2. Join the workspace with that email → within seconds the row shows *In Slack channels* and the person is in both channels.
3. Revoke → they're gone from the cohort channel and can't log in.

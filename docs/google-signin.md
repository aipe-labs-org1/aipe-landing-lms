# Google sign-in and demo logins

## Google sign-in
Authorization-code flow without an SDK: `lib/google-oauth.ts` (pure helpers, tested in `tests/google.test.ts`), `app/auth/google/route.ts` (redirect), `app/auth/google/callback/route.ts` (exchange, verify, start session).

Setup (Google Cloud Console, APIs & Services):
1. OAuth consent screen: External, app name AIPE Labs, scopes `openid email profile`; publish it (Testing mode only allows listed test users).
2. Credentials → Create OAuth client ID → Web application. Authorized redirect URIs: `https://aipelabs.com/auth/google/callback` and `http://localhost:3000/auth/google/callback`.
3. Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` in `.env.local` and on Vercel (production and preview, secret as sensitive). The button appears on `/login` and `/apply` only when both are set. Preview deployments have other hostnames: add their redirect URI too, or test on production/local.

Behaviour: a verified Google email starts the same session a magic link does. Paid members and the team go to `next` (default `/learn`); anyone else goes to `/apply?from=google` (the cohort is application-based, so "sign up" = apply; the email is prefilled). Google never grants a seat.

## Demo/test logins
`aipedemouser1@aipelabs.com` and `aipedemouser2@aipelabs.com`: paid, onboarded members with no email step.
- Accounts: `node --env-file=<env file> scripts/seed-demo-users.mjs` (idempotent, takes no seat, no application row).
- Login: set `DEMO_LOGIN_PASSWORD` (12+ chars) on the app; `/login` then shows a "Demo or test account" form that accepts only these two emails with that password. Unset it to switch the login off.

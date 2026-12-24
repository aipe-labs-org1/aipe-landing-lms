# Google sign-in

## Google sign-in
Authorization-code flow without an SDK: `lib/google-oauth.ts` (pure helpers, tested in `tests/google.test.ts`), `app/auth/google/route.ts` (redirect), `app/auth/google/callback/route.ts` (exchange, verify, start session).

Setup (Google Cloud Console, APIs & Services):
1. OAuth consent screen: External, app name AIPE Labs, scopes `openid email profile`; publish it (Testing mode only allows listed test users).
2. Credentials → Create OAuth client ID → Web application. Authorized redirect URIs: `https://aipelabs.com/auth/google/callback` and `http://localhost:3000/auth/google/callback`.
3. Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` in `.env.local` and on Vercel (production and preview, secret as sensitive). The button appears on `/login` and `/apply` only when both are set. Preview deployments have other hostnames: add their redirect URI too, or test on production/local.

Behaviour: a verified Google email starts the same session a magic link does. Paid members and the team go to `next` (default `/learn`); anyone else goes to `/apply?from=google` (the cohort is application-based, so "sign up" = apply; the email is prefilled). Google never grants a seat.

## Test member
`aipedemo1@aipelabs.com` (a real Hostinger mailbox) is a paid, onboarded member for demos and testing. It logs in like anyone else: email link or Google. Create or repair it with `node --env-file=<env file> scripts/seed-test-member.mjs [email]` (idempotent, takes no seat).

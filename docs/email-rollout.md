# Email rollout (Resend)

The code side of #29 is done. These steps need the team's accounts.

## 1. Resend domain
1. Resend → **Domains → Add domain**. Use a subdomain such as `mail.<yourdomain>` so marketing mail never affects it.
2. Add the SPF (TXT), DKIM (TXT) and MX records Resend shows at your DNS provider.
3. Add DMARC at `_dmarc.<yourdomain>`: `v=DMARC1; p=none; rua=mailto:<team inbox>`. Tighten to `p=quarantine` after a clean week.
4. Wait for **Verified** in Resend.
5. Resend → **API Keys → Create**, permission **Sending access**, limited to that domain.

## 2. Vercel env (Production and Preview)
```bash
vercel env add RESEND_API_KEY production      # repeat for preview
vercel env add EMAIL_FROM production          # "AIPE Labs <hello@mail.yourdomain>"
vercel env add EMAIL_REPLY_TO production      # an inbox the team reads
vercel env add RESEND_WEBHOOK_SECRET production
vercel env ls                                 # confirm ADMIN_EMAILS is set in production
```
Without `RESEND_API_KEY` and `EMAIL_FROM`, production now fails every send (logged, visible in `/admin`) instead of silently printing.

## 3. Database
`npm run db:migrate` against production (adds migration 005, an index for the webhook lookup).

## 4. Delivery webhook
Resend → **Webhooks → Add endpoint**: `<APP_URL>/api/resend/webhook`, events `email.delivered`, `email.bounced`, `email.complained`. Copy the signing secret into `RESEND_WEBHOOK_SECRET`.

## 5. Test on the preview, then production
On the preview deployment, send each type to a Gmail and one non-Gmail inbox, and check none land in spam:
- [ ] Magic-link login (`/login` with an `ADMIN_EMAILS` address)
- [ ] Application received (`/apply`)
- [ ] Team alert (arrives at `ADMIN_EMAILS`)
- [ ] Waitlist (only when the cohort is full; check the text in `lib/emails.ts` instead)
- [ ] Accepted, with payment link (accept in `/admin/applications`)
- [ ] Rejected
- [ ] Welcome (pay with Razorpay test keys)

Then in production run one real application through apply → accept → pay → welcome, and watch Resend's dashboard and `/admin/applications` → **Email problems** for the first few days.

// Demo/test logins: full member access without email. Off unless DEMO_LOGIN_PASSWORD is set, and only
// for the emails below (not the team, not anyone else). Accounts are created by scripts/seed-demo-users.mjs.
import { createHash, timingSafeEqual } from "node:crypto";

export const DEMO_EMAILS = ["aipedemouser1@aipelabs.com", "aipedemouser2@aipelabs.com"];

export function demoLoginEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return !!env.DEMO_LOGIN_PASSWORD && env.DEMO_LOGIN_PASSWORD.length >= 12;
}

export function checkDemoLogin(email: string, password: string, env: Record<string, string | undefined> = process.env): boolean {
  if (!demoLoginEnabled(env)) return false;
  const sha = (s: string) => createHash("sha256").update(s).digest();
  // Always compare, so timing doesn't reveal whether the email was a demo one.
  const passwordOk = timingSafeEqual(sha(password), sha(env.DEMO_LOGIN_PASSWORD!));
  return DEMO_EMAILS.includes(email.trim().toLowerCase()) && passwordOk;
}

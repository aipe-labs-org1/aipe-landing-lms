import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { canLogIn, startSession } from "@/lib/auth";
import { appUrl } from "@/lib/env";
import { exchangeCode, GOOGLE_COOKIE, googleConfigured, profileFromIdToken, safeNext } from "@/lib/google-oauth";

function same(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/**
 * Step 2: Google sends the person back with a one-time code. Verified Google email = proven
 * ownership, so we start a session. Paid members (and the team) land where they were going; anyone
 * else lands on /apply, which is how a new person "signs up" (the cohort is application-based).
 */
export async function GET(req: Request) {
  const fail = (code: string) => {
    const res = NextResponse.redirect(new URL(`/login?error=${code}`, appUrl()), 303);
    res.cookies.delete({ name: GOOGLE_COOKIE, path: "/auth/google" });
    return res;
  };
  if (!googleConfigured()) return fail("google");

  const url = new URL(req.url);
  if (url.searchParams.get("error")) return fail("google_cancelled");
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const cookie = req.headers.get("cookie")?.match(new RegExp(`(?:^|; )${GOOGLE_COOKIE}=([^;]+)`))?.[1];
  const [savedState, nonce, nextB64] = cookie?.split(".") ?? [];
  if (!code || !state || !savedState || !nonce || !same(state, savedState)) return fail("google");

  try {
    const clientId = process.env.GOOGLE_CLIENT_ID!;
    const idToken = await exchangeCode({
      code,
      clientId,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
      redirectUri: `${appUrl()}/auth/google/callback`,
    });
    const { email } = profileFromIdToken(idToken, { clientId, nonce });
    await startSession(email);
    const next = safeNext(nextB64 ? Buffer.from(nextB64, "base64url").toString("utf8") : "/learn");
    const dest = (await canLogIn(email)) ? next : "/apply?from=google";
    const res = NextResponse.redirect(new URL(dest, appUrl()), 303);
    res.cookies.delete({ name: GOOGLE_COOKIE, path: "/auth/google" });
    return res;
  } catch (err) {
    console.error("[google] sign-in failed:", err instanceof Error ? err.message : err);
    return fail("google");
  }
}

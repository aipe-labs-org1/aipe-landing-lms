import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { appUrl } from "@/lib/env";
import { GOOGLE_COOKIE, googleAuthUrl, googleConfigured, safeNext } from "@/lib/google-oauth";

/** Step 1: send the browser to Google. state (CSRF) and nonce live in a short-lived cookie. */
export async function GET(req: Request) {
  if (!googleConfigured()) return NextResponse.redirect(new URL("/login", appUrl()), 303);
  const next = safeNext(new URL(req.url).searchParams.get("next"));
  const state = randomBytes(16).toString("base64url");
  const nonce = randomBytes(16).toString("base64url");
  const res = NextResponse.redirect(
    googleAuthUrl({
      clientId: process.env.GOOGLE_CLIENT_ID!,
      redirectUri: `${appUrl()}/auth/google/callback`,
      state,
      nonce,
    }),
    303,
  );
  res.cookies.set(GOOGLE_COOKIE, `${state}.${nonce}.${Buffer.from(next).toString("base64url")}`, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/auth/google",
    maxAge: 600,
  });
  return res;
}

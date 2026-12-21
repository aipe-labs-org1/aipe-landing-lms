// Google sign-in (OAuth 2.0 authorization-code flow, OpenID Connect). No SDK: three small steps.
// Pure helpers only (no cookies, no DB) so they are unit tested; routes live in app/auth/google/**.

const AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
/** Short-lived cookie holding state, nonce and the page to return to. */
export const GOOGLE_COOKIE = "aipe_google";
const ISSUERS = ["https://accounts.google.com", "accounts.google.com"];

export type GoogleProfile = { email: string; name: string };

export function googleConfigured(env: Record<string, string | undefined> = process.env): boolean {
  return !!env.GOOGLE_CLIENT_ID && !!env.GOOGLE_CLIENT_SECRET;
}

export function googleAuthUrl(p: { clientId: string; redirectUri: string; state: string; nonce: string }): string {
  const url = new URL(AUTH_URL);
  url.searchParams.set("client_id", p.clientId);
  url.searchParams.set("redirect_uri", p.redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", "openid email profile");
  url.searchParams.set("state", p.state);
  url.searchParams.set("nonce", p.nonce);
  url.searchParams.set("prompt", "select_account");
  return url.toString();
}

/**
 * Reads the claims of an ID token and checks them. The token comes straight from Google's token
 * endpoint over TLS in exchange for our one-time code, so (per Google's docs) the signature need not
 * be re-verified; issuer, audience, expiry, nonce and a verified email are checked instead.
 */
export function profileFromIdToken(
  idToken: string,
  expect: { clientId: string; nonce: string },
  now = Date.now(),
): GoogleProfile {
  const part = idToken.split(".")[1];
  if (!part) throw new Error("Malformed ID token.");
  let c: Record<string, unknown>;
  try {
    c = JSON.parse(Buffer.from(part, "base64url").toString("utf8"));
  } catch {
    throw new Error("Malformed ID token.");
  }
  if (!ISSUERS.includes(String(c.iss))) throw new Error("Unexpected token issuer.");
  if (c.aud !== expect.clientId) throw new Error("Token was issued for another app.");
  if (typeof c.exp !== "number" || c.exp * 1000 < now) throw new Error("Token expired.");
  if (c.nonce !== expect.nonce) throw new Error("Nonce mismatch.");
  if (typeof c.email !== "string" || !c.email) throw new Error("Google did not share an email address.");
  if (c.email_verified !== true) throw new Error("Your Google email address is not verified.");
  const email = c.email.trim().toLowerCase();
  return { email, name: typeof c.name === "string" && c.name.trim() ? c.name.trim() : email.split("@")[0] };
}

export async function exchangeCode(p: {
  code: string;
  clientId: string;
  clientSecret: string;
  redirectUri: string;
}): Promise<string> {
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code: p.code,
      client_id: p.clientId,
      client_secret: p.clientSecret,
      redirect_uri: p.redirectUri,
      grant_type: "authorization_code",
    }),
  });
  const body = (await res.json().catch(() => ({}))) as { id_token?: string; error?: string };
  if (!res.ok || !body.id_token) throw new Error(`Google token exchange failed: ${body.error ?? res.status}`);
  return body.id_token;
}

/** `next` is only ever a path on this site. */
export function safeNext(next: unknown): string {
  return typeof next === "string" && next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/\\")
    ? next
    : "/learn";
}

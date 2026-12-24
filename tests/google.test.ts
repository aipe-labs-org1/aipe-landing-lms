// Google sign-in claim checks. No network.
import assert from "node:assert/strict";
import { test } from "node:test";
import { googleAuthUrl, googleConfigured, profileFromIdToken, safeNext } from "../lib/google-oauth.ts";

const NOW = Date.UTC(2026, 11, 21);
const tok = (claims: Record<string, unknown>) =>
  `x.${Buffer.from(JSON.stringify(claims)).toString("base64url")}.y`;
const good = { iss: "https://accounts.google.com", aud: "cid", exp: NOW / 1000 + 600, nonce: "n1", email: "Ada@Example.com", email_verified: true, name: "Ada L" };
const expect = { clientId: "cid", nonce: "n1" };

test("profileFromIdToken accepts a good token and lowercases the email", () => {
  assert.deepEqual(profileFromIdToken(tok(good), expect, NOW), { email: "ada@example.com", name: "Ada L" });
});

test("profileFromIdToken rejects bad issuer, audience, expiry, nonce and unverified email", () => {
  for (const bad of [
    { iss: "https://evil.example" }, { aud: "other" }, { exp: NOW / 1000 - 1 }, { nonce: "n2" },
    { email_verified: false }, { email: undefined },
  ]) assert.throws(() => profileFromIdToken(tok({ ...good, ...bad }), expect, NOW), `${JSON.stringify(bad)}`);
  assert.throws(() => profileFromIdToken("garbage", expect, NOW));
});

test("googleAuthUrl and config", () => {
  const u = new URL(googleAuthUrl({ clientId: "cid", redirectUri: "https://a.test/cb", state: "s", nonce: "n" }));
  assert.equal(u.searchParams.get("scope"), "openid email profile");
  assert.equal(u.searchParams.get("state"), "s");
  assert.equal(googleConfigured({ GOOGLE_CLIENT_ID: "a" }), false);
  assert.equal(googleConfigured({ GOOGLE_CLIENT_ID: "a", GOOGLE_CLIENT_SECRET: "b" }), true);
});

test("safeNext only allows local paths", () => {
  assert.equal(safeNext("/learn/x"), "/learn/x");
  for (const bad of ["//evil.test", "https://evil.test", "/\\evil.test", null, 5]) assert.equal(safeNext(bad), "/learn");
});

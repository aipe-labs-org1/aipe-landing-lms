import Link from "next/link";
import { redirect } from "next/navigation";
import { Topbar } from "@/components/Topbar";
import { canLogIn, sessionEmail } from "@/lib/auth";
import { demoLoginEnabled } from "@/lib/demo";
import { googleConfigured } from "@/lib/google-oauth";
import { DemoLoginForm, LoginForm } from "./LoginForm";

export const metadata = { title: "Log in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const { next, error } = await searchParams;
  const safe = next?.startsWith("/") && !next.startsWith("//") ? next : "/learn";
  const signedIn = await sessionEmail();
  if (signedIn && (await canLogIn(signedIn))) redirect(safe);

  return (
    <>
      <Topbar />
      <main className="narrow stack">
        {signedIn ? (
          <>
            <div>
              <div className="label">Signed in</div>
              <h1>You&apos;re signed in as {signedIn}</h1>
              <p className="muted">There&apos;s no paid seat for this email yet, so the courses are locked. Apply for Cohort 1, or log out and use the email you paid with.</p>
            </div>
            <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
              <Link className="btn" href="/apply">Apply for Cohort 1</Link>
              <form action="/logout" method="post"><button className="btn ghost" type="submit">Log out</button></form>
            </div>
          </>
        ) : (<>
        <div>
          <div className="label">Members</div>
          <h1>Log in to AIPE Labs</h1>
          <p className="muted">{googleConfigured() ? "Continue with Google, or we'll email you a one-time link." : "We'll email you a one-time link. No password."}</p>
        </div>
        {error === "expired" && (
          <div className="notice err">That link has expired or was already used. Request a new one.</div>
        )}
        {(error === "google" || error === "google_cancelled") && (
          <div className="notice err">
            {error === "google_cancelled" ? "Google sign-in was cancelled." : "Google sign-in didn't work. Try again, or use the email link."}
          </div>
        )}
        {googleConfigured() && (
          <>
            <a className="btn" href={`/auth/google?next=${encodeURIComponent(safe)}`}>Continue with Google</a>
            <p className="small dim" style={{ margin: 0 }}>or</p>
          </>
        )}
        <LoginForm next={safe} />
        {demoLoginEnabled() && <DemoLoginForm next={safe} />}
        <p className="small dim">
          Not a member yet? <Link href="/apply">Apply for Cohort 1</Link>. Signing in with Google doesn&apos;t grant a seat; courses unlock once your seat is paid.
        </p>
        </>)}
      </main>
    </>
  );
}

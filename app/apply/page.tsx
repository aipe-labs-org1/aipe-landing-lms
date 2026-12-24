import Link from "next/link";
import { Topbar } from "@/components/Topbar";
import { cohortFull } from "@/lib/applications";
import { dbConfigured } from "@/lib/db";
import { applicationsClosed, COHORT, deadlineLabel, startLabel } from "@/lib/cohort";
import { canLogIn, sessionEmail } from "@/lib/auth";
import { googleConfigured } from "@/lib/google-oauth";
import { ApplyForm } from "./ApplyForm";

export const metadata = { title: `Apply for ${COHORT.name}` };
export const dynamic = "force-dynamic";

export default async function ApplyPage({ searchParams }: { searchParams: Promise<{ from?: string }> }) {
  const { from } = await searchParams;
  if (!dbConfigured()) return <NotOpenYet />;
  let full: boolean;
  try {
    full = await cohortFull();
  } catch (err) {
    // Database unreachable or misconfigured: don't send live traffic to a 500.
    console.error("apply: database check failed", err);
    return <NotOpenYet />;
  }
  const signedIn = await sessionEmail();
  const hasSeat = signedIn ? await canLogIn(signedIn) : false;
  const closed = applicationsClosed();
  const deadline = deadlineLabel();
  const waitlist = full || closed;

  return (
    <>
      <Topbar />
      <main className="narrow stack">
        {signedIn && !hasSeat ? (
          <div className="notice warn">
            You&apos;re signed in as <b>{signedIn}</b>, but there&apos;s no paid seat for that email yet. Apply below; once you&apos;re accepted and paid, your courses unlock.{" "}
            <form action="/logout" method="post" style={{ display: "inline" }}>
              <button className="linkbtn" type="submit">Not you? Log out</button>
            </form>
          </div>
        ) : from === "learn" ? (
          <div className="notice warn">
            Courses unlock once your seat is paid. Apply below, or <Link href="/login">log in</Link> with the email you paid with.
          </div>
        ) : null}
        <div>
          <div className="label">AIPE Labs · {COHORT.name}</div>
          {waitlist ? (
            <>
              <h1>{full ? `${COHORT.name} is full` : `Applications for ${COHORT.name} are closed`}</h1>
              <p className="muted">Join the waitlist. If a seat opens, you hear first. You&apos;ll also get first access to the next cohort.</p>
            </>
          ) : (
            <>
              <h1>Apply for {COHORT.name}</h1>
              <p className="muted">
                For founders and indie builders with an AI-generated prototype or a tightly scoped idea who want to ship a working pilot in 14 days (about 1.5–2 hours a day).{" "}
                Starts {startLabel()}. {COHORT.priceLabel} founding price, {COHORT.seatCap} seats.
                {deadline && <> Apply by <strong style={{ color: "var(--text)" }}>{deadline}</strong>.</>}
              </p>
            </>
          )}
        </div>

        {!waitlist && (
          <div className="notice">
            <strong>How it works.</strong> Application-based. We review applications within 48 hours. If you&apos;re
            accepted, you get a payment link for {COHORT.priceLabel}. Once you pay, your 14-day path and the four reference courses unlock.
          </div>
        )}

        {!signedIn && googleConfigured() && (
          <a className="btn" href="/auth/google?next=%2Fapply">Continue with Google</a>
        )}
        <ApplyForm submitLabel={waitlist ? "Join the waitlist" : "Send application"} defaultEmail={signedIn ?? undefined} />
      </main>
    </>
  );
}

// Shown when the database isn't connected yet, instead of a server error.
function NotOpenYet() {
  return (
    <>
      <Topbar />
      <main className="narrow stack">
        <div className="label">AIPE Labs · {COHORT.name}</div>
        <h1>Applications open shortly</h1>
        <p className="muted">
          The application form isn&apos;t live yet. Follow <a href="https://x.com/aipe_labs">@aipe_labs on X</a> and we&apos;ll post the
          moment it opens.
        </p>
        <p><Link href="/">← Back to AIPE Labs</Link></p>
      </main>
    </>
  );
}

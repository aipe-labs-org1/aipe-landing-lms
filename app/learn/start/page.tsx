import Link from "next/link";

export const metadata = { title: "Start here" };

// Where members land after onboarding: how the LMS works and what to do first.
export default async function StartPage() {
  return (
    <main className="page" id="main" tabIndex={-1}>
      <div className="label">AIPE Labs · Step 2 of 2</div>
      <h1>You&apos;re in. Here&apos;s how it works.</h1>
      <div className="stack" style={{ marginTop: 20 }}>
        <div className="card">
          <strong>1. Follow your 14 days.</strong> <Link href="/learn">Your path</Link> shows today&apos;s outcome, the lesson to read, a short task list
          and the evidence to submit. Both Claude Code and Codex lead to the same outcome each day. The four courses stay as a reference library.
        </div>
        <div className="card">
          <strong>2. Build.</strong> Write your plan as GitHub issues, then point Claude Code or Codex at them one by one:
          build, test, review, deploy. The cohort stack is Vercel + Supabase. By Day 14 you show a live URL and a reviewed pull request.
        </div>
        <div className="card">
          <strong>3. Use the toolkit.</strong> <Link href="/learn/toolkit">Toolkit</Link> has the skills, prompts and agents we use.
          Drop them into your repo.
        </div>
        <div className="card">
          <strong>4. Join live.</strong> Day 1 kickoff, a mid-cohort build session and demo day, plus daily help in Slack.
          Your invite is in your welcome email.
        </div>
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
          <Link className="btn" href="/learn/path/1">Start Day 1</Link>
          <Link className="btn ghost" href="/learn">Your path</Link>
        </div>
      </div>
    </main>
  );
}

import Link from "next/link";
import { getCourses } from "@/lib/content";

export const metadata = { title: "Start here" };

// Where members land after onboarding: how the LMS works and what to do first.
export default async function StartPage() {
  const courses = await getCourses();
  const first = courses[0]?.lessons[0];
  return (
    <main className="page" id="main" tabIndex={-1}>
      <div className="label">AIPE Labs · Step 2 of 2</div>
      <h1>You&apos;re in. Here&apos;s how it works.</h1>
      <div className="stack" style={{ marginTop: 20 }}>
        <div className="card">
          <strong>1. Learn.</strong> <Link href="/learn">Courses</Link> has four tracks, one lesson and one build task a day.
          Tick a lesson off when its &ldquo;Done when&rdquo; list is true. Your progress is saved, and the home page shows where you left off.
        </div>
        <div className="card">
          <strong>2. Build.</strong> Write your plan as GitHub issues, then point Claude Code or Codex at them one by one:
          build, test, merge, deploy. Deploy to Vercel + Supabase or Firebase + Google Cloud.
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
          {first && <Link className="btn" href={`/learn/${first.id}`}>Start lesson 1</Link>}
          <Link className="btn ghost" href="/learn">All courses</Link>
        </div>
      </div>
    </main>
  );
}

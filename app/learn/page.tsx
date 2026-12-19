import Link from "next/link";
import { ProgressBar } from "@/components/ProgressBar";
import { requireMember } from "@/lib/auth";
import { COHORT } from "@/lib/cohort";
import { getCourses } from "@/lib/content";
import { nextAction, TOOL_LABEL } from "@/lib/path-logic";
import { isAdmin } from "@/lib/env";
import { memberPath } from "@/lib/path";
import { courseProgress } from "@/lib/progress";

export const metadata = { title: "Your Cohort 1 path" };

export default async function LearnPage() {
  const member = await requireMember();
  const [courses, { path, route, published, states, progress }] = await Promise.all([getCourses(), memberPath(member.id, { drafts: isAdmin(member.email) })]);

  const all = courses.flatMap((c) => c.lessons.map((l) => ({ ...l, courseTitle: c.title })));
  const last = member.lastLesson ? all.find((l) => l.id === member.lastLesson) : undefined;
  const firstName = member.name.split(" ")[0];
  const cur = progress.current;
  const day = cur ? path.days[cur.day - 1] : null;
  const action = day && cur ? nextAction(day, cur, published) : null;
  const dayStarted = !!cur && (cur.started || progress.daysDone > 0);

  return (
    <main className="page" id="main" tabIndex={-1}>
      <div className="label">AIPE Labs · {COHORT.name}</div>
      <h1>Welcome{progress.daysDone > 0 || last ? " back" : ""}, {firstName}</h1>
      <p className="muted" style={{ marginBottom: 24 }}>
        Your 14-day path takes you to a live pilot: a working URL, a reviewed pull request, a release check and your first-user experiment.
        Plan for {path.time}.
      </p>

      <section className="card path-hero" aria-labelledby="path-hero-h">
        {cur && day ? (
          <>
            <div className="small dim">{dayStarted ? "Continue" : "Start here"} · Day {cur.day} of {progress.totalDays}</div>
            <h2 id="path-hero-h" style={{ fontSize: 22, margin: "4px 0" }}>{day.title}</h2>
            <p className="muted">{day.outcome}</p>
            {route.tool
              ? <p className="small dim" style={{ marginTop: 6 }}>Your agent: {TOOL_LABEL[route.tool]} · <Link href="/learn/path#route">change</Link></p>
              : <p className="small" style={{ marginTop: 6, color: "var(--amber)" }}>Choose Claude Code or Codex to see your lessons.</p>}
            <div className="path-next">
              <div>
                <div className="small dim">Next required action</div>
                <div style={{ fontWeight: 700 }}>{action?.label ?? "Open today's page"}</div>
              </div>
              <Link className="btn" href={action?.href ?? `/learn/path/${cur.day}`}>{dayStarted ? "Continue" : "Start Day " + cur.day}</Link>
            </div>
          </>
        ) : (
          <>
            <h2 id="path-hero-h" style={{ fontSize: 22 }}>You&apos;ve finished all {progress.totalDays} days</h2>
            <p className="muted">Nice work. The team reviews your Day 14 submission before demo day.</p>
            <div className="path-next"><span /><Link className="btn" href="/learn/path/14">See your submission</Link></div>
          </>
        )}
        <div style={{ marginTop: 16 }}><ProgressBar completed={progress.daysDone} total={progress.totalDays} unit="days" /></div>
        <p className="small" style={{ marginTop: 10 }}><Link href="/learn/path">See all 14 days →</Link></p>
      </section>

      <section id="library" style={{ marginTop: 40 }} aria-labelledby="library-h">
        <h2 id="library-h">Reference library</h2>
        <p className="muted" style={{ marginBottom: 16 }}>
          Four courses to dip into whenever you need depth. Your path points you to the right lessons; nothing here is required.
        </p>

        {last && (
          <div className="card continue">
            <div>
              <div className="small dim">Pick up your last lesson</div>
              <div style={{ fontWeight: 700 }}>{last.title}</div>
              <div className="small muted">{last.courseTitle} · Day {last.day}</div>
            </div>
            <Link className="btn ghost" href={`/learn/${last.id}`}>Open</Link>
          </div>
        )}

        <div className="course-grid">
          {courses.map((c) => {
            const p = courseProgress(c, states);
            return (
              <Link key={c.slug} href={`/learn/${c.slug}`} className="course-card">
                <span className="small dim" style={{ fontFamily: "var(--mono)" }}>REFERENCE · {c.short ?? c.title}</span>
                <h3>{c.title}</h3>
                <p className="outcome">{c.description}</p>
                <div style={{ marginTop: "auto" }}><ProgressBar completed={p.stepsDone} total={p.steps} unit="steps" /></div>
              </Link>
            );
          })}
        </div>
      </section>
    </main>
  );
}

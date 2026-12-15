import Link from "next/link";
import { ProgressBar } from "@/components/ProgressBar";
import { requireMember } from "@/lib/auth";
import { COHORT } from "@/lib/cohort";
import { getCourses } from "@/lib/content";
import { courseProgress, memberProgressStates } from "@/lib/progress";

export const metadata = { title: "Your courses" };

export default async function LearnPage() {
  const member = await requireMember();
  const courses = await getCourses();
  const states = await memberProgressStates(member.id, courses);

  const all = courses.flatMap((c) => c.lessons.map((l) => ({ ...l, courseTitle: c.title })));
  const last = member.lastLesson ? all.find((l) => l.id === member.lastLesson) : undefined;
  const firstName = member.name.split(" ")[0];

  return (
    <main className="page" id="main" tabIndex={-1}>
      <div className="label">AIPE Labs · Cohort 1</div>
      <h1>Welcome back, {firstName}</h1>
      <p className="muted" style={{ marginBottom: 24 }}>Four courses. One lesson and one build task a day, for 14 days.</p>

      {last ? (
        <div className="card continue">
          <div>
            <div className="small dim">Continue where you left off</div>
            <div style={{ fontWeight: 700 }}>{last.title}</div>
            <div className="small muted">{last.courseTitle} · Day {last.day}</div>
          </div>
          <Link className="btn" href={`/learn/${last.id}`}>Continue</Link>
        </div>
      ) : all[0] ? (
        <div className="card continue">
          <div>
            <div className="small dim">Start here</div>
            <div style={{ fontWeight: 700 }}>{all[0].title}</div>
            <div className="small muted">{all[0].courseTitle} · Day 1</div>
          </div>
          <Link className="btn" href={`/learn/${all[0].id}`}>Start</Link>
        </div>
      ) : null}

      <div className="course-grid">
        {courses.map((c) => {
          const p = courseProgress(c, states);
          return (
            <Link key={c.slug} href={`/learn/${c.slug}`} className="course-card">
              <span className="small dim" style={{ fontFamily: "var(--mono)" }}>TRACK 0{c.order} · {COHORT.courseDays} DAYS</span>
              <h3>{c.title}</h3>
              <p className="outcome">By day {COHORT.courseDays}: {c.outcome}</p>
              <div style={{ marginTop: "auto" }}><ProgressBar completed={p.stepsDone} total={p.steps} unit="steps" /></div>
            </Link>
          );
        })}
      </div>
    </main>
  );
}

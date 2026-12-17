import Link from "next/link";
import { ProgressBar } from "@/components/ProgressBar";
import { ToolChooser } from "@/components/lms/ToolChooser";
import { requireMember } from "@/lib/auth";
import { COHORT } from "@/lib/cohort";
import { nextAction } from "@/lib/path-logic";
import { isAdmin } from "@/lib/env";
import { memberPath } from "@/lib/path";

export const metadata = { title: "Your 14 days" };

function statusOf(v: { complete: boolean; started: boolean; evidence: string }) {
  if (v.complete) return v.evidence === "reviewed" ? { text: "Reviewed", cls: "paid" } : { text: "Done", cls: "paid" };
  return v.started ? { text: "In progress", cls: "accepted" } : { text: "Not started", cls: "rejected" };
}

export default async function PathPage() {
  const member = await requireMember("/learn/path");
  const { path, route, published, progress } = await memberPath(member.id, { drafts: isAdmin(member.email) });
  const current = progress.current;
  const electives = path.electives.filter((e) => e.lessons.some((id) => published.has(id)));

  return (
    <main className="page">
      <div className="crumbs"><Link href="/learn">Home</Link><span>›</span><span>Your 14 days</span></div>
      <div className="label">AIPE Labs · {COHORT.name}</div>
      <h1>{path.title}</h1>
      <p className="muted" style={{ marginBottom: 20 }}>Plan for {path.time}. By Day 14 you show a live URL, a reviewed pull request, a release check and your first-user experiment.</p>

      <div style={{ marginBottom: 20 }}><ToolChooser current={route.tool} source={route.source} /></div>

      <div className="card" style={{ marginBottom: 24 }}>
        <ProgressBar completed={progress.daysDone} total={progress.totalDays} unit="days" />
      </div>

      <ol className="path-list">
        {path.days.map((d, i) => {
          const v = progress.views[i];
          const s = statusOf(v);
          const isCurrent = current?.day === d.day;
          const action = isCurrent ? nextAction(d, v, published) : null;
          return (
            <li key={d.day} className={isCurrent ? "current" : undefined}>
              <Link href={`/learn/path/${d.day}`} className="path-row">
                <span className="path-num">Day {d.day}</span>
                <span className="path-main">
                  <strong>{d.title}</strong>
                  <span className="small muted">{d.outcome}</span>
                  {action && <span className="small" style={{ color: "var(--accent-hover)" }}>Next: {action.label}</span>}
                </span>
                <span className={`pill ${s.cls}`}>{s.text}</span>
              </Link>
            </li>
          );
        })}
      </ol>

      {electives.length > 0 && (
        <section style={{ marginTop: 40 }}>
          <h2>Optional electives</h2>
          <p className="muted small" style={{ marginBottom: 12 }}>Extra depth when you want it. These never affect your progress.</p>
          <div className="course-grid">
            {electives.map((e) => (
              <div key={e.id} className="card stack" style={{ gap: 8 }}>
                <strong>{e.title}</strong>
                <span className="small muted">{e.summary}</span>
                <ul className="lesson-list">
                  {e.lessons.filter((id) => published.has(id)).map((id) => (
                    <li key={id}><Link href={`/learn/${id}`}>{published.get(id)!.title}</Link></li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </section>
      )}
      <p className="small dim" style={{ marginTop: 32 }}>The four courses stay available as a <Link href="/learn#library">reference library</Link>.</p>
    </main>
  );
}

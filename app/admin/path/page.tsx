import Link from "next/link";
import { evidenceQueue, getLessonIndex, getPath, teamPathProgress } from "@/lib/path";
import { pathProblems, sourceMap, TOOL_LABEL, type RouteCoverage } from "@/lib/path-logic";
import { reviewSubmission } from "../actions";

export const dynamic = "force-dynamic";

const READINESS = {
  lesson: { text: "Lesson + tasks", cls: "paid" },
  partial: { text: "One route has no lesson", cls: "waitlist" },
  activity: { text: "Tasks and evidence only", cls: "refund_needed" },
} as const;

function Route({ label, c }: { label: string; c: RouteCoverage }) {
  return (
    <div>
      <div className="small dim">{label}</div>
      {c.lessons.length === 0 ? <span className="small" style={{ color: "var(--amber)" }}>no lesson</span> : (
        <ul style={{ listStyle: "none", padding: 0 }}>
          {c.lessons.map((l) => (
            <li key={l.id} className="small">
              <Link href={`/learn/${l.id}`}>{l.title}</Link>{" "}
              <span className={`pill ${l.status === "ready" ? "paid" : "waitlist"}`}>{l.status === "ready" ? "published" : l.status}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// Team view of the Cohort 1 path: what each day is made of, what is missing, who owns it, and the evidence to review.
export default async function AdminPathPage() {
  const [path, index, queue, members] = await Promise.all([getPath(), getLessonIndex(), evidenceQueue(), teamPathProgress()]);
  const rows = sourceMap(path, index);
  const problems = pathProblems(path, index);
  const gaps = rows.filter((r) => r.readiness !== "lesson").length;
  const fieldLabel = (day: number, key: string) => path.days[day - 1]?.evidence.fields.find((f) => f.key === key)?.label ?? key;
  const open = queue.filter((s) => !s.reviewed).length;

  return (
    <main className="page" style={{ maxWidth: 1180 }}>
      <Link href="/admin/applications" className="small">← Applications</Link>
      <h1 style={{ marginTop: 8 }}>Cohort 1 path</h1>
      <p className="muted" style={{ marginBottom: 8 }}>
        {path.days.length} days · {gaps} days without a published lesson on at least one route · {open} submissions waiting for review.
        Sign-off: {path.signoff}. QA and publishing: {path.qa}. The path is defined in <code>content/cohort-1-path.json</code>.
      </p>
      {problems.length > 0 && <div className="notice warn">{problems.map((p) => <div key={p}>{p}</div>)}</div>}

      <h2 style={{ marginTop: 28 }}>Source map</h2>
      <p className="muted small" style={{ marginBottom: 12 }}>
        Members only see published lessons (<code>status: ready</code>). Drafts and missing lessons stay out of the path and are listed here.
      </p>
      <div className="table-scroll">
        <table className="data">
          <thead><tr><th>Day</th><th>Outcome</th><th>Claude Code route</th><th>Codex route</th><th>Readiness</th><th>Notion source</th><th>Missing</th><th>Owner</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.day}>
                <td><strong>{r.day}</strong></td>
                <td style={{ minWidth: 220 }}><strong>{r.title}</strong><div className="small muted">{r.outcome}</div>
                  <div className="small dim" style={{ marginTop: 4 }}>Evidence: {r.evidence.join("; ")}</div></td>
                <td style={{ minWidth: 200 }}><Route label="Required" c={r.claude} /></td>
                <td style={{ minWidth: 200 }}><Route label="Required" c={r.codex} /></td>
                <td><span className={`pill ${READINESS[r.readiness].cls}`}>{READINESS[r.readiness].text}</span></td>
                <td style={{ minWidth: 200 }}>
                  {r.notion.length === 0 && <span className="dim small">none yet</span>}
                  {r.notion.map((n) => (
                    <div key={n.title} className="small">
                      {n.url ? <a href={n.url} target="_blank" rel="noopener noreferrer">{n.title}</a> : n.title}{" "}
                      <span className="dim">({n.state === "no-access" ? "no access" : n.state})</span>
                    </div>
                  ))}
                </td>
                <td style={{ minWidth: 220 }}>{r.missing.length === 0 ? <span className="dim small">nothing</span> : <ul style={{ paddingLeft: 16 }}>{r.missing.map((m) => <li key={m} className="small">{m}</li>)}</ul>}</td>
                <td>{r.owner}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h2 style={{ marginTop: 40 }}>Electives</h2>
      <div className="table-scroll">
        <table className="data">
          <thead><tr><th>Elective</th><th>Lessons</th></tr></thead>
          <tbody>
            {path.electives.map((e) => (
              <tr key={e.id}>
                <td><strong>{e.title}</strong><div className="small muted">{e.summary}</div></td>
                <td>{e.lessons.length === 0 ? <span className="small" style={{ color: "var(--amber)" }}>no lesson yet</span> : e.lessons.map((id) => {
                  const st = index.get(id)?.status;
                  return <div key={id} className="small"><Link href={`/learn/${id}`}>{index.get(id)?.title ?? id}</Link> <span className={`pill ${st === "ready" ? "paid" : "waitlist"}`}>{st === "ready" ? "published" : st ?? "unknown"}</span></div>;
                })}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h2 style={{ marginTop: 40 }}>Where members are</h2>
      {members.length === 0 ? <p className="muted">No paid members yet.</p> : (
        <div className="table-scroll">
          <table className="data">
            <thead><tr><th>Member</th><th>Agent</th><th>Days complete</th><th>Current day</th></tr></thead>
            <tbody>
              {members.map((m) => (
                <tr key={m.userId}>
                  <td><strong>{m.name}</strong><div className="small dim">{m.email}</div></td>
                  <td>{m.tool ? TOOL_LABEL[m.tool] : <span className="dim">not chosen</span>}</td>
                  <td>{m.daysDone} of {path.days.length}</td>
                  <td>{m.current ? `Day ${m.current}` : "Finished"}{!m.started && <span className="dim small"> (not started)</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <h2 id="reviews" style={{ marginTop: 40 }}>Evidence to review</h2>
      {queue.length === 0 ? <p className="muted">Nothing submitted yet.</p> : (
        <div className="table-scroll">
          <table className="data">
            <thead><tr><th>Member</th><th>Day</th><th>Evidence</th><th>Review</th></tr></thead>
            <tbody>
              {queue.map((s) => (
                <tr key={`${s.userId}-${s.day}`}>
                  <td><strong>{s.name}</strong><div className="small dim">{s.email}</div></td>
                  <td>{s.day}</td>
                  <td style={{ minWidth: 320 }}>
                    {Object.entries(s.fields).map(([k, v]) => (
                      <div key={k} className="small"><span className="dim">{fieldLabel(s.day, k)}: </span>
                        {/^https:\/\//.test(v) ? <a href={v} target="_blank" rel="noopener noreferrer">{v.replace("https://", "")}</a> : v}</div>
                    ))}
                  </td>
                  <td>
                    {s.reviewed ? (
                      <div className="small"><span className="pill paid">Reviewed</span> by {s.reviewedBy}{s.reviewNote ? `: ${s.reviewNote}` : ""}</div>
                    ) : <span className="pill accepted">Waiting</span>}
                    <form action={reviewSubmission} className="stack" style={{ gap: 6, marginTop: 8 }}>
                      <input type="hidden" name="userId" value={s.userId} />
                      <input type="hidden" name="day" value={s.day} />
                      <input type="hidden" name="reviewed" value={s.reviewed ? "0" : "1"} />
                      {!s.reviewed && <input name="note" maxLength={500} placeholder="Note for the member (optional)" aria-label="Note for the member" />}
                      <button className={`btn sm${s.reviewed ? " ghost" : ""}`} type="submit">{s.reviewed ? "Undo review" : "Mark reviewed"}</button>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </main>
  );
}

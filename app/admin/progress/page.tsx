import Link from "next/link";
import { memberProgress } from "@/lib/applications";
import { githubUpdates, quizScores } from "@/lib/progress";
import { getCourses } from "@/lib/content";

export const dynamic = "force-dynamic";

export default async function ProgressPage() {
  const [members, courses, updates, scores] = await Promise.all([memberProgress(), getCourses(), githubUpdates(100), quizScores(100)]);
  return (
    <main className="page">
      <Link href="/admin/applications" className="small">← Applications</Link>
      <h1 style={{ marginTop: 8 }}>Member progress</h1>
      <p className="muted" style={{ marginBottom: 20 }}>Lessons completed per course. {members.length} paid members.</p>
      {members.length === 0 ? (
        <p className="muted">No paid members yet.</p>
      ) : (
        <div className="table-scroll">
          <table className="data">
            <thead>
              <tr><th>Member</th>{courses.map((c) => <th key={c.slug}>{c.short ?? c.title}</th>)}</tr>
            </thead>
            <tbody>
              {members.map((m) => {
                const done = new Set(m.lessons);
                return (
                  <tr key={m.email}>
                    <td><strong>{m.name}</strong><div className="small dim">{m.email}</div></td>
                    {courses.map((c) => {
                      const n = c.lessons.filter((l) => done.has(l.id)).length;
                      const furthest = [...c.lessons].reverse().find((l) => done.has(l.id));
                      return (
                        <td key={c.slug}>
                          {n} / {c.lessons.length}
                          {furthest && <div className="small dim">up to Day {furthest.day}</div>}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <h2 style={{ marginTop: 40 }}>Latest GitHub updates</h2>
      {updates.length === 0 ? <p className="muted">None yet.</p> : (
        <div className="table-scroll">
          <table className="data">
            <thead><tr><th>Member</th><th>Day</th><th>Link</th><th>Note</th></tr></thead>
            <tbody>
              {updates.map((u, i) => (
                <tr key={i}>
                  <td><strong>{u.name}</strong><div className="small dim">{u.email}</div></td>
                  <td>{u.lesson_slug}</td>
                  <td><a href={String(u.url)} target="_blank" rel="noopener noreferrer">{String(u.url).replace("https://github.com/", "")}</a></td>
                  <td className="build">{u.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <h2 style={{ marginTop: 40 }}>Quiz scores</h2>
      {scores.length === 0 ? <p className="muted">None yet.</p> : (
        <div className="table-scroll">
          <table className="data">
            <thead><tr><th>Member</th><th>Lesson</th><th>Best</th><th>Tries</th><th>Passed</th></tr></thead>
            <tbody>
              {scores.map((s, i) => (
                <tr key={i}>
                  <td><strong>{s.name}</strong><div className="small dim">{s.email}</div></td>
                  <td>{s.lesson_slug}</td>
                  <td>{s.best} / {s.total}</td>
                  <td>{s.attempts}</td>
                  <td>{s.completed_at ? "Yes" : "Not yet"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </main>
  );
}

import Link from "next/link";
import { getAllCourses } from "@/lib/content";

export const dynamic = "force-dynamic";

function format(videoId: string | undefined, type: string): string {
  if (type !== "video") return "text";
  if (!videoId) return "video (not recorded)";
  return videoId.includes(":") ? videoId.split(":")[0] : "bunny";
}

// Content tracker: what exists, how it's classified, and what's still to write or record.
export default async function ContentPage() {
  const courses = await getAllCourses();
  const all = courses.flatMap((c) => c.lessons.map((l) => ({ ...l, courseTitle: c.short ?? c.title })));
  const count = (f: (l: (typeof all)[number]) => boolean) => all.filter(f).length;

  return (
    <main className="page">
      <Link href="/admin/applications" className="small">← Applications</Link>
      <h1 style={{ marginTop: 8 }}>Content tracker</h1>
      <p className="muted" style={{ marginBottom: 20 }}>
        {all.length} lessons · {count((l) => l.status === "draft")} draft · {count((l) => !l.category)} unclassified ·{" "}
        {count((l) => l.type === "video" && !l.videoId)} videos not recorded
      </p>
      {courses.map((c) => (
        <section key={c.slug} style={{ marginBottom: 28 }}>
          <h2>{c.title}</h2>
          <div className="table-scroll">
            <table className="data">
              <thead><tr><th>Day</th><th>Lesson</th><th>Category</th><th>Stack</th><th>Format</th><th>Status</th></tr></thead>
              <tbody>
                {c.lessons.map((l) => (
                  <tr key={l.id}>
                    <td>{l.day}</td>
                    <td><Link href={`/learn/${l.id}`}>{l.title}</Link></td>
                    <td>{l.category ?? <span className="dim">unclassified</span>}</td>
                    <td>{l.stack ?? <span className="dim">—</span>}</td>
                    <td>{format(l.videoId, l.type)}</td>
                    <td>{l.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ))}
    </main>
  );
}

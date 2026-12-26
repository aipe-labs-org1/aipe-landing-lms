import Link from "next/link";
import { notFound } from "next/navigation";
import { EvidenceForm } from "@/components/lms/EvidenceForm";
import { Check } from "@/components/lms/Syllabus";
import { ToolChooser } from "@/components/lms/ToolChooser";
import { requireMember } from "@/lib/auth";
import { dayLessonId, dayLessons, dayIsToolSpecific, TOOL_LABEL } from "@/lib/path-logic";
import { isAdmin } from "@/lib/env";
import { memberPath } from "@/lib/path";
import { toggleDayTask } from "../actions";

type Props = { params: Promise<{ day: string }> };

export async function generateMetadata({ params }: Props) {
  const { day } = await params;
  return { title: `Day ${Number(day) || ""}` };
}

export default async function PathDayPage({ params }: Props) {
  const n = Number((await params).day);
  const member = await requireMember(`/learn/path/${n}`);
  const { path, route, published, states, progress } = await memberPath(member.id, { drafts: isAdmin(member.email) });
  const d = path.days.find((x) => x.day === n);
  if (!d) notFound();
  const v = progress.views[n - 1];
  const mine = states.get(dayLessonId(n));
  const checked = new Set<number>((mine?.practical?.data.checked as number[] | undefined) ?? []);
  const saved = (mine?.github?.data.fields as Record<string, string> | undefined) ?? {};
  const review = mine?.github?.data.review as { note?: string | null } | undefined;
  const prev = path.days[n - 2];
  const next = path.days[n];
  const optional = d.optional.filter((id) => published.has(id));
  const lessonLinks = dayLessons(d, route.tool, published).required;
  const pilot = lessonLinks.some((id) => /^(scaling|marketing)-your-app\//.test(id));
  const draftPreview = [...lessonLinks, ...optional].some((id) => published.get(id)?.draft);

  return (
    <main className="page">
      <div className="crumbs"><Link href="/learn">Home</Link><span>›</span><Link href="/learn/path">Your 14 days</Link><span>›</span><span>Day {n}</span></div>
      <div className="label">Day {n} of {path.days.length} · {path.time}</div>
      <h1>{d.title}</h1>
      <aside className="callout build" style={{ margin: "12px 0 8px" }}>
        <div className="callout-title">Today&apos;s outcome</div>
        <p>{d.outcome}</p>
      </aside>
      {pilot && <aside className="notice">
        <a href="/learn/assets/scaling-your-app/AIPE-Labs-Product-Launch-Workbook.xlsx" download>Download the Product Launch Workbook (.xlsx)</a>
        <p>Save once. Use your existing copy for both tracks. Open S{String(n).padStart(2,"0")} and M{String(n).padStart(2,"0")} from the dashboard. Submit only redacted evidence.</p>
      </aside>}
      {d.intro && <p className="muted" style={{ marginBottom: 20 }}>{d.intro}</p>}
      {draftPreview && <div className="notice warn" style={{ marginBottom: 16 }}>Team preview: lessons marked Draft are hidden from members until they&apos;re marked ready.</div>}
      {v.complete && <p className="quiz-score pass">Day {n} complete. {v.evidence === "reviewed" ? "The team has reviewed it." : "The team will review your evidence."}</p>}

      {(n === 1 || v.needsTool) && <div style={{ margin: "20px 0" }}><ToolChooser current={route.tool} source={route.source} /></div>}

      <section className="path-section" aria-labelledby="lesson-h">
        <h2 id="lesson-h">1 · Learn</h2>
        {v.needsTool ? (
          <p className="muted">Choose Claude Code or Codex above to see today&apos;s lesson.</p>
        ) : lessonLinks.length === 0 ? (
          <p className="muted">
            {dayIsToolSpecific(d) && route.tool
              ? `There is no ${TOOL_LABEL[route.tool]} lesson for today. The tasks below are the whole day.`
              : "There is no lesson for today. The tasks below are the whole day."}
          </p>
        ) : (
          <ul className="path-lessons">
            {v.lessons.map((l) => (
              <li key={l.id}>
                <Link href={`/learn/${l.id}`}>
                  <Check done={l.done} />
                  <span><strong>{published.get(l.id)!.title}</strong>{published.get(l.id)!.draft && <span className="pill" style={{ marginLeft: 8 }}>Draft</span>}
                    <span className="small dim"> · {l.done ? "Done" : `${l.stepsDone} of ${l.steps} parts`}</span></span>
                </Link>
              </li>
            ))}
          </ul>
        )}
        {lessonLinks.length > 0 && <p className="small dim" style={{ marginTop: 8 }}>Required lessons and their quizzes count toward the day. Videos and labs are optional.</p>}
      </section>

      <section className="path-section checklist" id="tasks" aria-labelledby="tasks-h">
        <h2 id="tasks-h">2 · Do · {v.tasks.done} of {v.tasks.total}</h2>
        <ul>
          {d.tasks.map((t, i) => (
            <li key={i}>
              <form action={toggleDayTask}>
                <input type="hidden" name="day" value={n} />
                <input type="hidden" name="index" value={i} />
                <button type="submit" className={checked.has(i) ? "on" : ""} aria-pressed={checked.has(i)}>
                  <Check done={checked.has(i)} /> <span>{t}</span>
                </button>
              </form>
            </li>
          ))}
        </ul>
      </section>

      <section className="path-section" id="evidence" aria-labelledby="evidence-h">
        <h2 id="evidence-h">3 · Show your work
          {v.evidence !== "none" && <span className={`pill ${v.evidence === "reviewed" ? "paid" : "accepted"}`} style={{ marginLeft: 10 }}>{v.evidence === "reviewed" ? "Reviewed by the team" : "Submitted"}</span>}
        </h2>
        {pilot && (
          <p className="small muted">
            Use one shared update for engineering, scaling and marketing. Include observations and unresolved risks.
            {n === 7 && " Build clinic — show the preview, test, access checks, timing, audience, offer and independent feedback. Record one change."}
            {n === 14 && " Pilot review — demonstrate the live journey, recovery, monitoring, costs, conversion test and outreach. Record the release decision and 30-day plan."}
          </p>
        )}
        <EvidenceForm key={`${n}-${mine?.github?.data.submittedAt ?? "new"}`} day={n} fields={d.evidence.fields} saved={saved} status={v.evidence} reviewNote={review?.note} />
      </section>

      {optional.length > 0 && (
        <section className="path-section" aria-labelledby="opt-h">
          <h2 id="opt-h">Optional reading</h2>
          <p className="small muted" style={{ marginBottom: 8 }}>Extra depth. Skipping these never holds you back.</p>
          <ul className="lesson-list">
            {optional.map((id) => <li key={id}><Link href={`/learn/${id}`}><span className="mark" /><span>{published.get(id)!.title}{published.get(id)!.draft && <span className="pill" style={{ marginLeft: 8 }}>Draft</span>}</span></Link></li>)}
          </ul>
        </section>
      )}

      <nav className="pager" aria-label="Day navigation" style={{ marginTop: 40 }}>
        {prev && <Link href={`/learn/path/${prev.day}`}><span>← Previous</span>Day {prev.day}: {prev.title}</Link>}
        {next && <Link href={`/learn/path/${next.day}`} className="next"><span>Next →</span>Day {next.day}: {next.title}</Link>}
      </nav>
    </main>
  );
}

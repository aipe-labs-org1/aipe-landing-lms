import Link from "next/link";

/** Sticky strip under the site bar: course name, one overall progress bar, steps done. */
export function ProgressHeader({ course, href, pct, stepsDone, steps, daysDone, days }: {
  course: string; href: string; pct: number; stepsDone: number; steps: number; daysDone: number; days: number;
}) {
  return (
    <div className="lms-bar">
      <label htmlFor="syllabus-open" className="btn ghost sm syllabus-toggle" role="button">☰ Syllabus</label>
      <Link href={href} className="lms-bar-title">{course}</Link>
      <div className="lms-bar-progress">
        <div className={`bar${steps && stepsDone === steps ? " full" : ""}`} role="progressbar" aria-label="Course progress"
          aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
          <span style={{ width: `${pct}%` }} />
        </div>
      </div>
      <div className="lms-bar-stat small"><strong>{pct}%</strong><span className="dim"> · {daysDone}/{days} days · {stepsDone}/{steps} steps</span></div>
    </div>
  );
}

import Link from "next/link";
import { COHORT } from "@/lib/cohort";
import type { Course } from "@/lib/content";
import { courseFacts, formatMinutes, infoLines, parseMinutes } from "@/lib/course-info";
import { isLessonDone, isStepDone, STEP_LABEL, STEP_SHORT, type LessonState, type StepKey } from "@/lib/steps";
import { Check } from "./Syllabus";

type Props = {
  course: Course;
  /** member: progress and Continue. public: outline only, CTA goes to apply. */
  mode: "member" | "public";
  states?: Map<string, LessonState>;
  progress?: { pct: number; stepsDone: number; steps: number };
  ctaHref: string;
  ctaLabel: string;
};

/** Course landing page, laid out like deeplearning.ai course pages. Used by /learn/[course] and /courses/[course]. */
export function CourseLanding({ course, mode, states, progress, ctaHref, ctaLabel }: Props) {
  const facts = courseFacts(course.lessons);
  const learn = course.learn.length ? course.learn : course.lessons.flatMap((l) => l.objectives).slice(0, 6);

  return (
    <main className="clanding" id="main" tabIndex={-1}>
      <nav className="crumbs" aria-label="Breadcrumb">
        <Link href={mode === "member" ? "/learn" : "/"}>{mode === "member" ? "Courses" : "AIPE Labs"}</Link><span>›</span>
        <span>{course.short ?? course.title}</span>
      </nav>

      <nav className="anchors" aria-label="On this page">
        <a href="#overview">Overview</a><a href="#outline">Course outline</a>
        {course.instructors.length > 0 && <a href="#instructors">Instructors</a>}
      </nav>

      <header className="chero" id="overview">
        <div>
          <div className="badges">
            <span className="badge">{course.level}</span>
            {facts.minutes > 0 && <span className="badge ghost">{formatMinutes(facts.minutes)}</span>}
            <span className="badge ghost">{COHORT.courseDays} days</span>
          </div>
          <h1>{course.title}</h1>
          <p className="chero-sub">{course.description}</p>
          {course.instructors.length > 0 && (
            <p className="small muted">Instructors: {course.instructors.map((i) => i.name).join(", ")}</p>
          )}
          {mode === "member" && progress && progress.steps > 0 && (
            <div className="chero-progress">
              <div className={`bar${progress.pct === 100 ? " full" : ""}`} role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress.pct} aria-label="Course progress"><span style={{ width: `${progress.pct}%` }} /></div>
              <span className="small dim">{progress.pct}% · {progress.stepsDone} of {progress.steps} steps</span>
            </div>
          )}
          <Link className="btn lg" href={ctaHref}>{ctaLabel}</Link>
        </div>
        <InfoCard course={course} lines={infoLines(facts, course.level, COHORT.courseDays)} ctaHref={ctaHref} ctaLabel={ctaLabel} cta={false} />
      </header>

      <section className="csection">
        <h2>What you&apos;ll build</h2>
        <p className="outcome-card">{course.outcome}</p>
      </section>

      {learn.length > 0 && (
        <section className="csection">
          <h2>What you&apos;ll learn</h2>
          <ul className="learn-list">{learn.map((x) => <li key={x}>{x}</li>)}</ul>
        </section>
      )}

      <section className="csection">
        <h2>About this course</h2>
        <div className="prose">
          <p>{course.about ?? `${course.description} Each day has a video, a short lesson, a quiz, a hands-on build and a GitHub update, so you finish with something real.`}</p>
          <p>Every day follows the same rhythm:</p>
          <ol>
            <li><strong>{STEP_LABEL.video}</strong> to see the idea in action.</li>
            <li><strong>{STEP_LABEL.content}</strong> with the detail and the commands.</li>
            <li><strong>{STEP_LABEL.quiz}</strong> to check it landed.</li>
            <li><strong>{STEP_LABEL.practical}</strong> where you build it yourself, with a checklist.</li>
            <li><strong>{STEP_LABEL.github}</strong> so the team and your cohort see what you shipped.</li>
          </ol>
        </div>
      </section>

      <section className="csection">
        <h2>Who should join?</h2>
        <p className="muted" style={{ maxWidth: "70ch" }}>
          {course.audience ?? "Founders, indie hackers and engineers who want to ship a real product in 14 days. You don't need to be an expert; you do need to build every day."}
        </p>
      </section>

      <section className="csection" id="outline">
        <h2>Course outline</h2>
        <p className="small dim" style={{ marginBottom: 12 }}>
          {count(facts.lessons, "lesson")}{facts.videos ? ` · ${count(facts.videos, "video")}` : ""}{facts.quizzes ? ` · ${count(facts.quizzes, "quiz", "quizzes")}` : ""}{facts.projects ? ` · ${count(facts.projects, "project")}` : ""}
        </p>
        <ol className="outline-rows">
          {course.lessons.map((l) => {
            const st = states?.get(l.id);
            const mins = parseMinutes(l.duration);
            return (
              <li key={l.id}>
                {mode === "member" ? (
                  <Link href={`/learn/${l.id}`}>
                    <Check done={isLessonDone(l.steps, st)} />
                    <Row day={l.day} title={l.title} mins={mins} steps={l.steps} done={(s) => isStepDone(st, s)} />
                  </Link>
                ) : (
                  <div className="row-static"><Row day={l.day} title={l.title} mins={mins} steps={l.steps} /></div>
                )}
              </li>
            );
          })}
        </ol>
      </section>

      {course.instructors.length > 0 && (
        <section className="csection" id="instructors">
          <h2>Instructors</h2>
          <div className="instructors">
            {course.instructors.map((i) => (
              <div key={i.name} className="instructor">
                <div className="avatar" aria-hidden>{i.name.split(" ").map((w) => w[0]).slice(0, 2).join("")}</div>
                <div><strong>{i.name}</strong>{i.role && <div className="small muted">{i.role}</div>}</div>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="cta-band">
        <div>
          <h2 style={{ marginBottom: 4 }}>{mode === "member" ? "Pick up where you left off" : `Join ${course.short ?? course.title}`}</h2>
          <p className="muted small">{mode === "member" ? "One day at a time." : "Part of AIPE Labs Cohort 1. Apply and we review within 48 hours."}</p>
        </div>
        <Link className="btn lg" href={ctaHref}>{ctaLabel}</Link>
      </section>
    </main>
  );
}

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function Row({ day, title, mins, steps, done }: {
  day: number; title: string; mins: number; steps: StepKey[]; done?: (s: StepKey) => boolean;
}) {
  return (
    <>
      <span className="row-day">Day {day}</span>
      <span className="row-title">{title}</span>
      <span className="row-chips">
        {steps.map((s) => <span key={s} className={`chip${done?.(s) ? " on" : ""}`}>{STEP_SHORT[s]}</span>)}
      </span>
      <span className="row-mins dim small">{mins ? `${mins}m` : ""}</span>
    </>
  );
}

function InfoCard({ lines, course, ctaHref, ctaLabel, cta }: { lines: string[]; course: Course; ctaHref: string; ctaLabel: string; cta: boolean }) {
  return (
    <aside className="info-card" aria-label="Course details">
      <ul>{lines.map((l) => <li key={l}>{l}</li>)}</ul>
      {course.updated && <p className="small dim">Updated {course.updated}</p>}
      {course.instructors[0] && <p className="small dim">Instructor: {course.instructors[0].name}</p>}
      <p className="small dim">Provider: AIPE Labs</p>
      {cta && <Link className="btn" href={ctaHref}>{ctaLabel}</Link>}
    </aside>
  );
}

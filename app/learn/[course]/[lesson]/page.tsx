import Link from "next/link";
import { notFound } from "next/navigation";
import { GithubForm } from "@/components/lms/GithubForm";
import { ProgressHeader } from "@/components/lms/ProgressHeader";
import { QuizForm } from "@/components/lms/QuizForm";
import { Check, Syllabus } from "@/components/lms/Syllabus";
import { Video } from "@/components/Video";
import { requireMember } from "@/lib/auth";
import { getCourse, getLesson, type Lesson } from "@/lib/content";
import { isAdmin } from "@/lib/env";
import { renderMdx } from "@/lib/mdx";
import { daysUsingLesson } from "@/lib/path-logic";
import { getPath } from "@/lib/path";
import { courseProgress, memberProgressStates, rememberLesson } from "@/lib/progress";
import { isLessonDone, isStepDone, isStepKey, nextStep, STEP_LABEL, STEP_SHORT, type LessonState, type StepKey } from "@/lib/steps";
import { markPractical, markStep, toggleChecklist } from "../../actions";

type Props = {
  params: Promise<{ course: string; lesson: string }>;
  searchParams: Promise<{ step?: string }>;
};

export async function generateMetadata({ params }: Props) {
  const { course, lesson } = await params;
  return { title: (await getLesson(course, lesson))?.title ?? "Lesson" };
}

export default async function LessonPage({ params, searchParams }: Props) {
  const { course: courseSlug, lesson: lessonSlug } = await params;
  const member = await requireMember();
  // The team can open draft lessons to review them; members get a 404 (drafts are hidden from them).
  const drafts = isAdmin(member.email);
  const [course, lesson] = await Promise.all([getCourse(courseSlug, { drafts }), getLesson(courseSlug, lessonSlug, { drafts })]);
  if (!course || !lesson) notFound();

  const [states, cohortPath] = await Promise.all([memberProgressStates(member.id, [course]), getPath()]);
  const inPath = daysUsingLesson(cohortPath, lesson.id);
  await rememberLesson(member.id, lesson.id);
  const st = states.get(lesson.id);

  const asked = (await searchParams).step;
  const step: StepKey = isStepKey(asked) && lesson.steps.includes(asked) ? asked : nextStep(lesson.steps, st) ?? lesson.steps[0];
  const p = courseProgress(course, states);

  // Previous and next across every (lesson, step) in the course.
  const flat = course.lessons.flatMap((l) => l.steps.map((s) => ({ l, s })));
  const at = flat.findIndex((x) => x.l.id === lesson.id && x.s === step);
  const prev = flat[at - 1];
  const next = flat[at + 1];
  const href = (x: { l: { id: string }; s: StepKey }) => `/learn/${x.l.id}?step=${x.s}`;

  return (
    <>
      <input type="checkbox" id="syllabus-open" className="visually-hidden" aria-hidden tabIndex={-1} />
      <label htmlFor="syllabus-open" className="scrim" aria-hidden />
      <ProgressHeader course={course.title} href={`/learn/${course.slug}`} {...p} />

      <div className="lms">
        <aside className="lms-left">
          <Syllabus course={course} states={states} current={lesson} step={step} />
        </aside>

        <main className="lms-main" id="main" tabIndex={-1}>
          <div className="label">Day {lesson.day}{lesson.duration ? ` · ${lesson.duration}` : ""}{lesson.category ? ` · ${lesson.category}` : ""}</div>
          {lesson.status === "draft" && (
            <div className="notice warn" style={{ marginBottom: 16 }}>Draft preview. Members can&apos;t see this lesson until it&apos;s marked ready.</div>
          )}
          <h1>{lesson.title}</h1>
          {inPath.length > 0 && (
            <p className="small path-note">
              Part of your Cohort 1 path:{" "}
              {inPath.map((x, i) => (
                <span key={x.day}>{i > 0 && ", "}<Link href={`/learn/path/${x.day}`}>Day {x.day}, {x.title}</Link> ({x.role})</span>
              ))}
            </p>
          )}
          {lesson.summary && <p className="muted" style={{ marginBottom: 16 }}>{lesson.summary}</p>}

          <div className="step-tabs" role="tablist" aria-label="Steps for this day">
            {lesson.steps.map((s) => (
              <Link key={s} href={`/learn/${lesson.id}?step=${s}`} role="tab" aria-selected={s === step} aria-current={s === step ? "step" : undefined}>
                <Check done={isStepDone(st, s)} />
                <span>{STEP_SHORT[s]}</span>
              </Link>
            ))}
          </div>

          <section className="step-panel" aria-label={STEP_LABEL[step]}>
            <StepBody lesson={lesson} step={step} state={st} />
          </section>

          <footer className="step-footer">
            {isLessonDone(lesson.steps, st) && <p className="quiz-score pass">Day {lesson.day} complete. Nice work.</p>}
            <nav className="pager" aria-label="Step navigation">
              {prev && (
                <Link href={href(prev)}><span>← Previous</span>{prev.l.id === lesson.id ? STEP_LABEL[prev.s] : `Day ${prev.l.day}: ${prev.l.title}`}</Link>
              )}
              {next && (
                <Link href={href(next)} className="next"><span>Next →</span>{next.l.id === lesson.id ? STEP_LABEL[next.s] : `Day ${next.l.day}: ${next.l.title}`}</Link>
              )}
            </nav>
          </footer>
        </main>
      </div>
    </>
  );
}

function DoneToggle({ lessonId, step, done, labelOn, labelOff }: { lessonId: string; step: StepKey; done: boolean; labelOn: string; labelOff: string }) {
  return (
    <form action={markStep} style={{ marginTop: 24 }}>
      <input type="hidden" name="lessonId" value={lessonId} />
      <input type="hidden" name="step" value={step} />
      <input type="hidden" name="done" value={done ? "0" : "1"} />
      <button type="submit" className={`btn${done ? " done" : ""}`} aria-pressed={done}>{done ? `✓ ${labelOn} · click to undo` : labelOff}</button>
    </form>
  );
}

async function StepBody({ lesson, step, state }: { lesson: Lesson; step: StepKey; state: LessonState | undefined }) {
  const done = isStepDone(state, step);

  if (step === "video") {
    return (
      <>
        <Video videoId={lesson.videoId} title={lesson.title} />
        <DoneToggle lessonId={lesson.id} step="video" done={done} labelOn="Watched" labelOff="Mark as watched" />
      </>
    );
  }

  if (step === "content") {
    const body = await renderMdx(lesson.body);
    return (
      <>
        {lesson.objectives.length > 0 && (
          <aside className="callout note" style={{ marginBottom: 20 }}>
            <div className="callout-title">By the end of today you can</div>
            <ul>{lesson.objectives.map((o) => <li key={o}>{o}</li>)}</ul>
          </aside>
        )}
        <div className="prose">{body}</div>
        <Assets lesson={lesson} />
        <DoneToggle lessonId={lesson.id} step="content" done={done} labelOn="Read" labelOff="Mark as read" />
      </>
    );
  }

  if (step === "quiz") {
    const q = state?.quiz?.data;
    return (
      <QuizForm
        lessonId={lesson.id}
        questions={lesson.quiz.map(({ q, options }) => ({ q, options }))}
        passPct={lesson.passScore}
        best={q?.best as number | undefined}
        attempts={q?.attempts as number | undefined}
        passed={done}
      />
    );
  }

  if (step === "practical") {
    const practical = lesson.practical ? await renderMdx(lesson.practical) : null;
    const checked = new Set<number>((state?.practical?.data.checked as number[] | undefined) ?? []);
    return (
      <>
        {practical && <div className="prose">{practical}</div>}
        {lesson.checklist.length > 0 ? (
          <div className="checklist">
            <div className="label" style={{ marginTop: 24 }}>Your checklist · {checked.size} of {lesson.checklist.length}</div>
            <ul>
              {lesson.checklist.map((item, i) => (
                <li key={i}>
                  <form action={toggleChecklist}>
                    <input type="hidden" name="lessonId" value={lesson.id} />
                    <input type="hidden" name="index" value={i} />
                    <button type="submit" className={checked.has(i) ? "on" : ""} aria-pressed={checked.has(i)}>
                      <Check done={checked.has(i)} /> <span>{item}</span>
                    </button>
                  </form>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <form action={markPractical} style={{ marginTop: 24 }}>
            <input type="hidden" name="lessonId" value={lesson.id} />
            <input type="hidden" name="done" value={done ? "0" : "1"} />
            <button type="submit" className={`btn${done ? " done" : ""}`} aria-pressed={done}>{done ? "✓ Done · click to undo" : "I finished the practical work"}</button>
          </form>
        )}
        <Assets lesson={lesson} only={["template", "skill", "prompt"]} title="Templates and files for today" />
      </>
    );
  }

  const g = state?.github?.data;
  return (
    <>
      <div className="prose" style={{ marginBottom: 20 }}>
        <p>Push what you built today to GitHub and paste the link here with one line on what works now. The team reads these, and you post the same link in #daily-ships.</p>
      </div>
      <GithubForm lessonId={lesson.id} url={g?.url as string | undefined} note={g?.note as string | undefined} done={done} />
    </>
  );
}

function Assets({ lesson, only, title = "Downloads" }: { lesson: Lesson; only?: string[]; title?: string }) {
  const list = lesson.assets.filter((a) => !only || only.includes(a.kind));
  if (list.length === 0) return null;
  return (
    <aside className="assets">
      <div className="label">{title}</div>
      <ul>
        {list.map((a) => (
          <li key={a.file}>
            <a href={`/learn/assets/${lesson.course}/${a.file}`} download>
              <span className="kind">{a.kind}</span>
              <span><strong>{a.title}</strong>{a.description && <span className="small dim"> · {a.description}</span>}</span>
            </a>
          </li>
        ))}
      </ul>
    </aside>
  );
}

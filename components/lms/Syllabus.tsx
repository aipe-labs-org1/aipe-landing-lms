import Link from "next/link";
import type { Course, LessonMeta } from "@/lib/content";
import { lessonsByDay } from "@/lib/content";
import { isLessonDone, isStepDone, STEP_LABEL, type LessonState, type StepKey } from "@/lib/steps";

const ICON: Record<StepKey, string> = { video: "▶", content: "≣", quiz: "?", practical: "✎", github: "↗" };

export function Check({ done }: { done: boolean }) {
  return <span className={`tick${done ? " on" : ""}`} aria-label={done ? "Done" : "Not done"}>{done ? "✓" : ""}</span>;
}

/** Left pane: the whole course grouped by day, the open lesson expanded into its steps. */
export function Syllabus({ course, states, current, step }: {
  course: Course;
  states: Map<string, LessonState>;
  current: LessonMeta;
  step: StepKey;
}) {
  return (
    <nav className="syllabus" aria-label="Course syllabus">
      {lessonsByDay(course).map(({ day, lessons }) => (
        <div key={day} className="syl-day">
          <div className="syl-day-label">Day {day}</div>
          {lessons.length === 0 && <div className="small dim" style={{ padding: "4px 10px" }}>Coming soon</div>}
          {lessons.map((l) => {
            const st = states.get(l.id);
            const open = l.id === current.id;
            return (
              <details key={l.id} open={open} className="syl-lesson">
                <summary>
                  <Check done={isLessonDone(l.steps, st)} />
                  <Link href={`/learn/${l.id}`} aria-current={open ? "page" : undefined}>{l.title}</Link>
                </summary>
                <ul>
                  {l.steps.map((s) => (
                    <li key={s}>
                      <Link href={`/learn/${l.id}?step=${s}`} aria-current={open && s === step ? "step" : undefined}>
                        <Check done={isStepDone(st, s)} />
                        <span className="step-ico" aria-hidden>{ICON[s]}</span>
                        <span>{STEP_LABEL[s]}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </details>
            );
          })}
        </div>
      ))}
    </nav>
  );
}

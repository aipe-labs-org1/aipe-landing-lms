import "server-only";
import type { Course, LessonMeta } from "./content";
import { db } from "./db";
import { isLessonDone, stepProgress, type LessonState, type StepKey } from "./steps";

export type States = Map<string, LessonState>;

/** Everything one member has done: step rows per lesson. */
export async function memberStates(userId: string): Promise<States> {
  const rows = await db()`
    select lesson_slug, step, completed_at, data from cohort.step_progress where user_id = ${userId}`;
  const states: States = new Map();
  for (const r of rows) {
    const st = states.get(r.lesson_slug as string) ?? {};
    st[r.step as StepKey] = { done: r.completed_at !== null, data: (r.data ?? {}) as Record<string, unknown> };
    states.set(r.lesson_slug as string, st);
  }
  return states;
}

/** Lessons marked complete by hand before steps existed (#22). They count as fully done. */
export async function legacyCompleted(userId: string): Promise<Set<string>> {
  const rows = await db()`select lesson_slug from cohort.lesson_progress where user_id = ${userId}`;
  return new Set(rows.map((r) => r.lesson_slug as string));
}

/** States with legacy completions folded in: a lesson ticked off the old way shows every step done. */
export async function memberProgressStates(userId: string, courses: Course[]): Promise<States> {
  const [states, legacy] = await Promise.all([memberStates(userId), legacyCompleted(userId)]);
  for (const c of courses) {
    for (const l of c.lessons) {
      if (!legacy.has(l.id)) continue;
      const st = states.get(l.id) ?? {};
      for (const s of l.steps) st[s] ??= { done: true, data: {} };
      states.set(l.id, st);
    }
  }
  return states;
}

export function courseProgress(course: Course, states: States) {
  return stepProgress(course.lessons, states);
}

/** Writes one step. `done` false keeps the row (and its data) but clears completion. */
export async function setStep(
  userId: string,
  lesson: Pick<LessonMeta, "id" | "steps">,
  step: StepKey,
  done: boolean,
  data?: Record<string, unknown>,
): Promise<void> {
  const json = db().json((data ?? {}) as never);
  await db()`
    insert into cohort.step_progress (user_id, lesson_slug, step, completed_at, data)
    values (${userId}, ${lesson.id}, ${step}, case when ${done}::boolean then now() else null end, ${json})
    on conflict (user_id, lesson_slug, step) do update set
      completed_at = case when ${done}::boolean then coalesce(cohort.step_progress.completed_at, now()) else null end,
      data = case when ${data !== undefined}::boolean then excluded.data else cohort.step_progress.data end,
      updated_at = now()`;
  await syncLesson(userId, lesson);
}

/** Keeps lesson_progress (day complete) in step with the step rows, for /admin/progress. */
async function syncLesson(userId: string, lesson: Pick<LessonMeta, "id" | "steps">): Promise<void> {
  const states = await memberStates(userId);
  if (isLessonDone(lesson.steps, states.get(lesson.id))) {
    await db()`
      insert into cohort.lesson_progress (user_id, lesson_slug) values (${userId}, ${lesson.id})
      on conflict do nothing`;
  } else {
    await db()`delete from cohort.lesson_progress where user_id = ${userId} and lesson_slug = ${lesson.id}`;
  }
}

export async function rememberLesson(userId: string, lessonId: string): Promise<void> {
  await db()`update cohort.users set last_lesson = ${lessonId} where id = ${userId} and last_lesson is distinct from ${lessonId}`;
}

/** Team view: the latest GitHub update per member per day. */
export async function githubUpdates(limit = 200) {
  return db()`
    select u.name, u.email, s.lesson_slug, s.completed_at, s.data->>'url' as url, s.data->>'note' as note
    from cohort.step_progress s join cohort.users u on u.id = s.user_id
    where s.step = 'github' and s.completed_at is not null
    order by s.updated_at desc limit ${limit}`;
}

/** Team view: quiz scores. */
export async function quizScores(limit = 500) {
  return db()`
    select u.name, u.email, s.lesson_slug, s.completed_at,
           (s.data->>'best')::int as best, (s.data->>'total')::int as total, (s.data->>'attempts')::int as attempts
    from cohort.step_progress s join cohort.users u on u.id = s.user_id
    where s.step = 'quiz' order by s.updated_at desc limit ${limit}`;
}

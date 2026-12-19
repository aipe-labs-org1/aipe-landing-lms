import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { cache } from "react";
import { getAllCourses, getCourses } from "./content";
import { db } from "./db";
import { getOnboarding } from "./onboarding";
import { memberProgressStates, setStep } from "./progress";
import {
  DAY_STEPS, dayLessonId, isTool, parsePath, pathProgress, resolveRoute, ROUTE_LESSON_ID,
  type CohortPath, type EvidenceValues, type LessonIndex, type PathProgress, type PublishedIndex, type Route, type Tool,
} from "./path-logic";

const FILE = path.join(process.cwd(), "content", "cohort-1-path.json");

/** The path definition, validated. Throws with a clear message if the file is malformed. */
export const getPath = cache(async (): Promise<CohortPath> => parsePath(JSON.parse(await readFile(FILE, "utf8"))));

/** Every lesson, whatever its status. For the team's source map and the path checks. */
export async function getLessonIndex(): Promise<LessonIndex> {
  const index: LessonIndex = new Map();
  for (const c of await getAllCourses()) for (const l of c.lessons) index.set(l.id, { title: l.title, status: l.status });
  return index;
}

/**
 * Only reviewed lessons (status: ready). Drafts and missing lessons never reach members.
 * `drafts: true` is the team preview: drafts are included and flagged, so the team can review the path before publishing.
 */
export async function getPublishedIndex(opts: { drafts?: boolean } = {}): Promise<PublishedIndex> {
  const index: PublishedIndex = new Map();
  for (const c of await (opts.drafts ? getAllCourses() : getCourses())) {
    for (const l of c.lessons) {
      if (l.status === "ready") index.set(l.id, { id: l.id, title: l.title, steps: l.steps });
      else if (opts.drafts) index.set(l.id, { id: l.id, title: l.title, steps: l.steps, draft: true });
    }
  }
  return index;
}

// ----- Member route -----

export async function savedTool(userId: string): Promise<Tool | null> {
  const rows = await db()`select data from cohort.step_progress where user_id = ${userId} and lesson_slug = ${ROUTE_LESSON_ID} and step = 'content'`;
  const tool = (rows[0]?.data as { tool?: unknown } | undefined)?.tool;
  return isTool(tool) ? tool : null;
}

export async function saveTool(userId: string, tool: Tool): Promise<void> {
  const data = db().json({ tool });
  await db()`
    insert into cohort.step_progress (user_id, lesson_slug, step, completed_at, data)
    values (${userId}, ${ROUTE_LESSON_ID}, 'content', now(), ${data})
    on conflict (user_id, lesson_slug, step) do update set data = excluded.data, updated_at = now()`;
}

export async function memberRoute(userId: string): Promise<Route> {
  const [chosen, onboarding] = await Promise.all([savedTool(userId), getOnboarding(userId)]);
  return resolveRoute(chosen, onboarding?.ai_tool);
}

/** Everything the path pages need for one member. `drafts: true` only for the team (draft preview). */
export async function memberPath(userId: string, opts: { drafts?: boolean } = {}): Promise<{ path: CohortPath; route: Route; published: PublishedIndex; progress: PathProgress; states: Awaited<ReturnType<typeof memberProgressStates>> }> {
  const [p, route, published, courses] = await Promise.all([getPath(), memberRoute(userId), getPublishedIndex(opts), opts.drafts ? getAllCourses() : getCourses()]);
  const states = await memberProgressStates(userId, courses);
  return { path: p, route, published, states, progress: pathProgress(p, route.tool, published, states) };
}

// ----- Day tasks and evidence -----

const dayMeta = (day: number) => ({ id: dayLessonId(day), steps: DAY_STEPS });

export async function setDayTasks(userId: string, day: number, checked: number[], total: number): Promise<void> {
  const sorted = [...new Set(checked)].sort((a, b) => a - b);
  await setStep(userId, dayMeta(day), "practical", sorted.length === total, { checked: sorted });
}

export async function saveDayEvidence(userId: string, day: number, values: EvidenceValues, summary: { url: string | null; note: string | null }): Promise<void> {
  // A new submission replaces the old one, and with it any earlier mentor review.
  await setStep(userId, dayMeta(day), "github", true, { fields: values, url: summary.url, note: summary.note, submittedAt: new Date().toISOString() });
}

/** Team: mark a member's day submission as reviewed (or undo it). Returns false if there is nothing submitted. */
export async function setEvidenceReview(userId: string, day: number, reviewer: string, reviewed: boolean, note?: string): Promise<boolean> {
  const id = dayLessonId(day);
  const rows = reviewed
    ? await db()`
        update cohort.step_progress
        set data = jsonb_set(data, '{review}', ${db().json({ status: "reviewed", by: reviewer, at: new Date().toISOString(), note: note || null })}::jsonb), updated_at = now()
        where user_id = ${userId} and lesson_slug = ${id} and step = 'github' and completed_at is not null
        returning 1`
    : await db()`
        update cohort.step_progress set data = data - 'review', updated_at = now()
        where user_id = ${userId} and lesson_slug = ${id} and step = 'github' and completed_at is not null
        returning 1`;
  return rows.length > 0;
}

export type Submission = {
  userId: string; name: string; email: string; day: number; submittedAt: Date;
  fields: Record<string, string>; reviewed: boolean; reviewedBy: string | null; reviewNote: string | null;
};

/** Team: every submitted day, unreviewed first. */
export async function evidenceQueue(limit = 300): Promise<Submission[]> {
  const rows = await db()`
    select u.id as user_id, u.name, u.email, s.lesson_slug, s.completed_at, s.data
    from cohort.step_progress s join cohort.users u on u.id = s.user_id
    where s.lesson_slug like 'path/day-%' and s.step = 'github' and s.completed_at is not null
    order by (s.data->'review') is null desc, s.updated_at desc
    limit ${limit}`;
  return rows.map((r) => {
    const data = (r.data ?? {}) as { fields?: Record<string, string>; review?: { by?: string; note?: string | null } };
    return {
      userId: r.user_id as string, name: r.name as string, email: r.email as string,
      day: Number(String(r.lesson_slug).replace("path/day-", "")),
      submittedAt: r.completed_at as Date, fields: data.fields ?? {},
      reviewed: !!data.review, reviewedBy: data.review?.by ?? null, reviewNote: data.review?.note ?? null,
    };
  });
}

/** Team: where each paid member is on the path. */
export async function teamPathProgress(): Promise<{ userId: string; name: string; email: string; tool: Tool | null; daysDone: number; current: number | null; started: boolean }[]> {
  const [p, published, courses, members] = await Promise.all([
    getPath(), getPublishedIndex(), getCourses(),
    db()`select u.id, u.name, u.email from cohort.users u
         join cohort.enrollments e on e.user_id = u.id and e.cohort = 'cohort-1' and e.status = 'paid' order by u.name`,
  ]);
  return Promise.all(members.map(async (m) => {
    const [route, states] = await Promise.all([memberRoute(m.id as string), memberProgressStates(m.id as string, courses)]);
    const prog = pathProgress(p, route.tool, published, states);
    return {
      userId: m.id as string, name: m.name as string, email: m.email as string, tool: route.tool,
      daysDone: prog.daysDone, current: prog.current?.day ?? null, started: prog.views.some((v) => v.started),
    };
  }));
}

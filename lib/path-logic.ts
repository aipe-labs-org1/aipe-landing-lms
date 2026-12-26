// The Cohort 1 guided path: 14 days, each with an outcome, required lessons, outcome tasks and evidence.
// Pure functions, no I/O, so the rules are unit-tested (tests/path.test.ts). Loading and storage live in lib/path.ts.
import { z } from "zod";
import { checkGithubUrl, isStepDone, type LessonState, type StepKey, type StepState } from "./steps";

export const TOOLS = ["claude", "codex"] as const;
export type Tool = (typeof TOOLS)[number];
export const TOOL_LABEL: Record<Tool, string> = { claude: "Claude Code", codex: "Codex" };
export const isTool = (v: unknown): v is Tool => typeof v === "string" && (TOOLS as readonly string[]).includes(v);

const lessonId = z.string().regex(/^[\w-]+\/[\w.-]+$/, 'lesson ids look like "<course>/<lesson>"');

const evidenceField = z.object({
  key: z.string().regex(/^[a-z][a-z0-9_]*$/),
  label: z.string().min(1),
  kind: z.enum(["text", "url", "github"]),
  required: z.boolean().default(true),
  help: z.string().optional(),
});

const daySchema = z.object({
  day: z.number().int().min(1),
  title: z.string().min(1),
  /** The required outcome, in the cohort brief's words. */
  outcome: z.string().min(1),
  intro: z.string().optional(),
  lessons: z.object({
    any: z.array(lessonId).default([]),
    claude: z.array(lessonId).default([]),
    codex: z.array(lessonId).default([]),
  }),
  /** Outcome tasks the learner ticks off. Same for both tools, so both routes converge. */
  tasks: z.array(z.string().min(1)).min(1),
  evidence: z.object({ fields: z.array(evidenceField).min(1) }),
  /** References that never affect completion. */
  optional: z.array(lessonId).default([]),
  /** For the team: where this day comes from and what is missing (shown in /admin/path). */
  source: z.object({
    owner: z.enum(["hitesh", "sujay"]),
    notion: z.array(z.object({ title: z.string(), url: z.string(), state: z.enum(["imported", "candidate", "no-access"]) })).default([]),
    missing: z.array(z.string()).default([]),
  }),
});

export const pathSchema = z.object({
  id: z.string(),
  title: z.string(),
  time: z.string(),
  signoff: z.string(),
  qa: z.string(),
  days: z.array(daySchema).min(1),
  electives: z.array(z.object({ id: z.string(), title: z.string(), summary: z.string(), lessons: z.array(lessonId) })).default([]),
});

export type CohortPath = z.infer<typeof pathSchema>;
export type PathDay = CohortPath["days"][number];
export type EvidenceField = PathDay["evidence"]["fields"][number];
export type Elective = CohortPath["electives"][number];

/** Parses and checks the path file: days run 1..n with no gaps, evidence keys are unique within a day. */
export function parsePath(raw: unknown): CohortPath {
  const path = pathSchema.parse(raw);
  path.days.forEach((d, i) => {
    if (d.day !== i + 1) throw new Error(`cohort path: day ${d.day} is out of order (expected day ${i + 1})`);
    const keys = d.evidence.fields.map((f) => f.key);
    if (new Set(keys).size !== keys.length) throw new Error(`cohort path: day ${d.day} repeats an evidence key`);
    if (!d.evidence.fields.some((f) => f.required)) throw new Error(`cohort path: day ${d.day} needs at least one required evidence field`);
  });
  return path;
}

/** Progress for a day is stored as steps on a stand-in lesson: tasks as "practical", evidence as "github". */
export const dayLessonId = (day: number) => `path/day-${day}`;
export const DAY_STEPS: StepKey[] = ["practical", "github"];
/** The member's chosen route lives on one stand-in row. */
export const ROUTE_LESSON_ID = "path/route";

// ----- Route (Claude Code or Codex) -----

export type Route = { tool: Tool | null; source: "chosen" | "onboarding" | "none" };

/**
 * Which tool a member follows. Their explicit choice on the path wins; otherwise the onboarding answer if it
 * names one tool. "Both", a missing answer or anything unexpected means they have to choose (tool: null).
 */
export function resolveRoute(chosen: unknown, onboarding: unknown): Route {
  if (isTool(chosen)) return { tool: chosen, source: "chosen" };
  if (isTool(onboarding)) return { tool: onboarding, source: "onboarding" };
  return { tool: null, source: "none" };
}

// ----- Lessons in a day -----

/** The parts of a lesson that count toward a day: the lesson itself and its quiz. Video never blocks. */
export function pathLessonSteps(steps: StepKey[]): StepKey[] {
  return steps.filter((s) => s === "content" || s === "quiz");
}

/** `draft` is only ever set in the team preview (see memberPath); members never get drafts. */
export type PublishedLesson = { id: string; title: string; steps: StepKey[]; draft?: boolean };
export type PublishedIndex = Map<string, PublishedLesson>;

/** Lessons a day lists for a route, split into published (shown, required) and not yet published (team only). */
export function dayLessons(day: PathDay, tool: Tool | null, published: PublishedIndex) {
  const declared = [...day.lessons.any, ...(tool ? day.lessons[tool] : [])];
  return {
    // Keep the legacy assignment until its short replacement is visible on this route.
    required: declared.filter((id) => {
      if (!published.has(id)) return false;
      const replacement = id.startsWith("marketing/") ? "marketing-your-app/"
        : id.startsWith("scalable-engineering/") ? "scaling-your-app/" : null;
      return !replacement || !declared.some((other) => other.startsWith(replacement) && published.has(other));
    }),
    unpublished: declared.filter((id) => !published.has(id)),
  };
}

/** True when the route choice changes what this day shows. */
export const dayIsToolSpecific = (day: PathDay) => day.lessons.claude.length > 0 || day.lessons.codex.length > 0;

// ----- Day and path progress -----

export type States = Map<string, LessonState>;
export type EvidenceStatus = "none" | "submitted" | "reviewed";

export function evidenceStatus(step: StepState | undefined): EvidenceStatus {
  if (!step?.done) return "none";
  const review = step.data.review as { status?: string } | undefined;
  return review?.status === "reviewed" ? "reviewed" : "submitted";
}

export type DayNext = { kind: "tool" } | { kind: "lesson"; lessonId: string } | { kind: "tasks" } | { kind: "evidence" } | null;

export type DayView = {
  day: number;
  /** Required lessons for this member, with how far through each they are. */
  lessons: { id: string; done: boolean; steps: number; stepsDone: number }[];
  tasks: { total: number; done: number };
  evidence: EvidenceStatus;
  needsTool: boolean;
  started: boolean;
  complete: boolean;
  next: DayNext;
};

export function dayView(day: PathDay, tool: Tool | null, published: PublishedIndex, states: States): DayView {
  const mine = states.get(dayLessonId(day.day));
  const lessons = dayLessons(day, tool, published).required.map((id) => {
    const steps = pathLessonSteps(published.get(id)!.steps);
    const st = states.get(id);
    const stepsDone = steps.filter((s) => isStepDone(st, s)).length;
    return { id, done: steps.length === stepsDone, steps: steps.length, stepsDone };
  });
  const checked = ((mine?.practical?.data.checked as number[] | undefined) ?? []).filter((i) => i >= 0 && i < day.tasks.length);
  const tasks = { total: day.tasks.length, done: new Set(checked).size };
  const evidence = evidenceStatus(mine?.github);
  const needsTool = tool === null && dayIsToolSpecific(day);

  const lessonsDone = lessons.every((l) => l.done);
  const tasksDone = tasks.done === tasks.total;
  const complete = !needsTool && lessonsDone && tasksDone && evidence !== "none";
  const started = lessons.some((l) => l.stepsDone > 0) || tasks.done > 0 || evidence !== "none";

  const pending = lessons.find((l) => !l.done);
  const next: DayNext = complete ? null
    : needsTool ? { kind: "tool" }
    : pending ? { kind: "lesson", lessonId: pending.id }
    : !tasksDone ? { kind: "tasks" }
    : { kind: "evidence" };

  return { day: day.day, lessons, tasks, evidence, needsTool, started, complete, next };
}

export type PathProgress = {
  views: DayView[];
  daysDone: number;
  totalDays: number;
  /** The first day not complete: where the member goes next. Null when all days are done. */
  current: DayView | null;
  pct: number;
};

export function pathProgress(path: CohortPath, tool: Tool | null, published: PublishedIndex, states: States): PathProgress {
  const views = path.days.map((d) => dayView(d, tool, published, states));
  const daysDone = views.filter((v) => v.complete).length;
  return {
    views, daysDone, totalDays: views.length,
    current: views.find((v) => !v.complete) ?? null,
    pct: views.length ? Math.round((daysDone / views.length) * 100) : 0,
  };
}

// ----- Evidence -----

export type EvidenceValues = Record<string, string>;
export type EvidenceResult =
  | { ok: true; values: EvidenceValues; warnings: string[] }
  | { ok: false; errors: Record<string, string>; values: EvidenceValues };

const TEXT_MIN = 10;
const TEXT_MAX = 1500;

function checkHttpsUrl(raw: string): { ok: true; url: string } | { ok: false; error: string } {
  let u: URL;
  try { u = new URL(raw.trim()); } catch { return { ok: false, error: "Paste a full link that starts with https://" }; }
  if (u.protocol !== "https:") return { ok: false, error: "The link must start with https://" };
  if (!u.hostname.includes(".") || u.username || u.password) return { ok: false, error: "That doesn't look like a public link." };
  if (u.toString().length > 500) return { ok: false, error: "That link is too long." };
  return { ok: true, url: u.toString() };
}

/** Checks the submitted fields for a day. Optional fields may be empty; required ones must be valid. */
export function validateEvidence(fields: EvidenceField[], input: Record<string, unknown>, githubUsername?: string | null): EvidenceResult {
  const values: EvidenceValues = {};
  const errors: Record<string, string> = {};
  const warnings: string[] = [];
  for (const f of fields) {
    const raw = String(input[f.key] ?? "").trim();
    if (!raw) {
      if (f.required) errors[f.key] = "This one is required.";
      continue;
    }
    if (f.kind === "text") {
      if (raw.length < TEXT_MIN) errors[f.key] = `Add a little more detail (at least ${TEXT_MIN} characters).`;
      else if (raw.length > TEXT_MAX) errors[f.key] = `Keep it under ${TEXT_MAX} characters.`;
      else values[f.key] = raw;
    } else if (f.kind === "url") {
      const r = checkHttpsUrl(raw);
      if (r.ok) values[f.key] = r.url; else errors[f.key] = r.error;
    } else {
      const r = checkGithubUrl(raw, githubUsername);
      if (!r.ok) errors[f.key] = r.error;
      else {
        values[f.key] = r.url;
        if (r.ownerMatches === false) warnings.push(`"${f.label}" isn't under the GitHub username you gave at onboarding (@${String(githubUsername).replace(/^@/, "")}). Saved anyway.`);
      }
    }
  }
  if (Object.keys(errors).length) return { ok: false, errors, values: Object.fromEntries(fields.map((f) => [f.key, String(input[f.key] ?? "").trim()])) };
  return { ok: true, values, warnings };
}

/** The first link and first note of a submission, kept in the old url/note shape so /admin/progress lists them. */
export function evidenceSummary(fields: EvidenceField[], values: EvidenceValues): { url: string | null; note: string | null } {
  const url = fields.find((f) => f.kind !== "text" && values[f.key]);
  const note = fields.find((f) => f.kind === "text" && values[f.key]);
  return { url: url ? values[url.key] : null, note: note ? values[note.key] : null };
}

// ----- For the team: source map and problems -----

export type LessonInfo = { title: string; status: "draft" | "ready" };
export type LessonIndex = Map<string, LessonInfo>;

export type RouteCoverage = { lessons: { id: string; title: string; status: "ready" | "draft" | "unknown" }[]; published: number };

export type SourceRow = {
  day: number;
  title: string;
  outcome: string;
  claude: RouteCoverage;
  codex: RouteCoverage;
  /** "lesson": both routes have a published lesson or the day needs none; "partial": one route has none; "activity": tasks and evidence only. */
  readiness: "lesson" | "partial" | "activity";
  evidence: string[];
  optional: { id: string; status: "ready" | "draft" | "unknown" }[];
  owner: "hitesh" | "sujay";
  notion: PathDay["source"]["notion"];
  missing: string[];
};

function coverage(ids: string[], index: LessonIndex): RouteCoverage {
  const lessons = ids.map((id) => {
    const info = index.get(id);
    return { id, title: info?.title ?? id, status: (info ? info.status : "unknown") as "ready" | "draft" | "unknown" };
  });
  return { lessons, published: lessons.filter((l) => l.status === "ready").length };
}

export function sourceMap(path: CohortPath, index: LessonIndex): SourceRow[] {
  return path.days.map((d) => {
    const claude = coverage([...d.lessons.any, ...d.lessons.claude], index);
    const codex = coverage([...d.lessons.any, ...d.lessons.codex], index);
    const readiness = claude.published > 0 && codex.published > 0 ? "lesson" : claude.published > 0 || codex.published > 0 ? "partial" : "activity";
    return {
      day: d.day, title: d.title, outcome: d.outcome, claude, codex, readiness,
      evidence: d.evidence.fields.map((f) => `${f.label}${f.required ? "" : " (optional)"}`),
      optional: d.optional.map((id) => ({ id, status: (index.get(id)?.status ?? "unknown") as "ready" | "draft" | "unknown" })),
      owner: d.source.owner, notion: d.source.notion, missing: d.source.missing,
    };
  });
}

/** Mistakes in the path file itself: lesson ids that don't exist, or a lesson used twice in one day. */
export function pathProblems(path: CohortPath, index: LessonIndex): string[] {
  const out: string[] = [];
  for (const d of path.days) {
    const all = [...d.lessons.any, ...d.lessons.claude, ...d.lessons.codex, ...d.optional];
    for (const id of all) if (!index.has(id)) out.push(`day ${d.day}: lesson "${id}" does not exist`);
    const required = [...d.lessons.any, ...d.lessons.claude, ...d.lessons.codex];
    for (const id of required) if (d.optional.includes(id)) out.push(`day ${d.day}: "${id}" is both required and optional`);
  }
  for (const e of path.electives) for (const id of e.lessons) if (!index.has(id)) out.push(`elective ${e.id}: lesson "${id}" does not exist`);
  return out;
}

/** Days (and whether required or optional) that use a lesson: drives the "Part of Cohort 1" note on lesson pages. */
export function daysUsingLesson(path: CohortPath, id: string): { day: number; title: string; role: "required" | "optional" }[] {
  const out: { day: number; title: string; role: "required" | "optional" }[] = [];
  for (const d of path.days) {
    if ([...d.lessons.any, ...d.lessons.claude, ...d.lessons.codex].includes(id)) out.push({ day: d.day, title: d.title, role: "required" });
    else if (d.optional.includes(id)) out.push({ day: d.day, title: d.title, role: "optional" });
  }
  return out;
}

// ----- The next thing to do -----

/** The one next action for a day: a label and where it goes. Null when the day is complete. */
export function nextAction(day: PathDay, view: DayView, published: PublishedIndex): { label: string; href: string } | null {
  const base = `/learn/path/${day.day}`;
  const n = view.next;
  if (!n) return null;
  if (n.kind === "tool") return { label: "Choose Claude Code or Codex", href: `${base}#route` };
  if (n.kind === "lesson") return { label: `Open the lesson: ${published.get(n.lessonId)?.title ?? "today's lesson"}`, href: `/learn/${n.lessonId}` };
  if (n.kind === "tasks") return { label: `Finish today's tasks (${view.tasks.done} of ${view.tasks.total} done)`, href: `${base}#tasks` };
  return { label: "Submit your evidence", href: `${base}#evidence` };
}

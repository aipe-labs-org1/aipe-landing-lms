// The five parts of a daily lesson and the rules for when they are done. Pure functions, no I/O,
// so the rules are unit-tested (tests/steps.test.ts).

export const STEPS = ["video", "content", "quiz", "practical", "github"] as const;
export type StepKey = (typeof STEPS)[number];

export const STEP_LABEL: Record<StepKey, string> = {
  video: "Video",
  content: "Lesson",
  quiz: "Quiz",
  practical: "Practical work",
  github: "GitHub update",
};

export const STEP_SHORT: Record<StepKey, string> = {
  video: "Video",
  content: "Read",
  quiz: "Quiz",
  practical: "Build",
  github: "Ship",
};

export type LessonShape = {
  type?: "text" | "video";
  videoId?: string;
  hasQuiz: boolean;
  hasPractical: boolean;
  /** front matter `github`; default is on whenever the day has practical work */
  github?: boolean;
};

/** Which steps a lesson has, in the order a member does them. */
export function stepsFor(l: LessonShape): StepKey[] {
  const steps: StepKey[] = [];
  if (l.type === "video" || l.videoId) steps.push("video");
  steps.push("content");
  if (l.hasQuiz) steps.push("quiz");
  if (l.hasPractical) steps.push("practical");
  if (l.github ?? l.hasPractical) steps.push("github");
  return steps;
}

export type StepState = { done: boolean; data: Record<string, unknown> };
/** One member's state for one lesson. A step that was never touched is absent. */
export type LessonState = Partial<Record<StepKey, StepState>>;

export function isStepDone(state: LessonState | undefined, step: StepKey): boolean {
  return state?.[step]?.done === true;
}

export function isLessonDone(steps: StepKey[], state: LessonState | undefined): boolean {
  return steps.length > 0 && steps.every((s) => isStepDone(state, s));
}

/** The first step still to do, or null when the day is complete. */
export function nextStep(steps: StepKey[], state: LessonState | undefined): StepKey | null {
  return steps.find((s) => !isStepDone(state, s)) ?? null;
}

export function isStepKey(v: unknown): v is StepKey {
  return typeof v === "string" && (STEPS as readonly string[]).includes(v);
}

/** Overall progress across lessons: steps done out of steps to do. */
export function stepProgress(
  lessons: { id: string; steps: StepKey[] }[],
  states: Map<string, LessonState>,
): { steps: number; stepsDone: number; days: number; daysDone: number; pct: number } {
  let steps = 0, stepsDone = 0, daysDone = 0;
  for (const l of lessons) {
    steps += l.steps.length;
    const st = states.get(l.id);
    stepsDone += l.steps.filter((s) => isStepDone(st, s)).length;
    if (isLessonDone(l.steps, st)) daysDone++;
  }
  return { steps, stepsDone, days: lessons.length, daysDone, pct: steps ? Math.round((stepsDone / steps) * 100) : 0 };
}

// ----- Quiz -----

export type QuizQuestion = { q: string; options: string[]; answer: number; explain?: string };

export type QuizResult = {
  score: number;
  total: number;
  passed: boolean;
  /** per question: the member's pick (or null) and whether it was right */
  results: { picked: number | null; correct: boolean; answer: number; explain?: string }[];
};

/** Grades answers (option index per question, null = unanswered). `pass` is a fraction, e.g. 0.8. */
export function gradeQuiz(questions: QuizQuestion[], picks: (number | null)[], pass = 0.8): QuizResult {
  const results = questions.map((q, i) => {
    const picked = picks[i] ?? null;
    return { picked, correct: picked === q.answer, answer: q.answer, explain: q.explain };
  });
  const score = results.filter((r) => r.correct).length;
  return { score, total: questions.length, passed: questions.length > 0 && score / questions.length >= pass - 1e-9, results };
}

// ----- GitHub update -----

export type GithubCheck = { ok: true; url: string; ownerMatches: boolean | null } | { ok: false; error: string };

/**
 * Accepts a link to a repo, commit, pull request, branch or gist on github.com.
 * `username` (from onboarding) only drives a soft warning: the link is accepted either way.
 */
export function checkGithubUrl(input: string, username?: string | null): GithubCheck {
  let u: URL;
  try {
    u = new URL(input.trim());
  } catch {
    return { ok: false, error: "Paste a full link that starts with https://github.com/" };
  }
  if (u.protocol !== "https:" || (u.hostname !== "github.com" && u.hostname !== "gist.github.com")) {
    return { ok: false, error: "The link must be on github.com." };
  }
  const owner = u.pathname.split("/").filter(Boolean)[0];
  if (!owner) return { ok: false, error: "The link needs a repo, commit or pull request, not just github.com." };
  u.hash = "";
  const handle = username?.replace(/^@/, "").trim().toLowerCase();
  return { ok: true, url: u.toString(), ownerMatches: handle ? owner.toLowerCase() === handle : null };
}

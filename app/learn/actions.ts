"use server";

import { revalidatePath } from "next/cache";
import { requireMember } from "@/lib/auth";
import { getLesson } from "@/lib/content";
import { getOnboarding } from "@/lib/onboarding";
import { memberStates, setStep } from "@/lib/progress";
import { checkGithubUrl, gradeQuiz, isStepKey, isStepDone, type QuizResult } from "@/lib/steps";

async function load(lessonId: string) {
  const member = await requireMember();
  const [course, slug] = lessonId.split("/");
  const lesson = course && slug ? await getLesson(course, slug) : null;
  return { member, lesson };
}

const refresh = () => revalidatePath("/learn", "layout");

/** Video and Lesson steps are marked by the member ("I watched it", "I read it"). Click again to undo. */
export async function markStep(form: FormData): Promise<void> {
  const lessonId = String(form.get("lessonId") ?? "");
  const step = String(form.get("step") ?? "");
  const done = form.get("done") === "1";
  const { member, lesson } = await load(lessonId);
  if (!lesson || !isStepKey(step) || !["video", "content"].includes(step) || !lesson.steps.includes(step)) return;
  await setStep(member.id, lesson, step, done);
  refresh();
}

export type QuizState = { error?: string; result?: QuizResult };

export async function submitQuiz(_prev: QuizState, form: FormData): Promise<QuizState> {
  const { member, lesson } = await load(String(form.get("lessonId") ?? ""));
  if (!lesson || lesson.quiz.length === 0) return { error: "This lesson has no quiz." };
  const picks = lesson.quiz.map((_, i) => {
    const v = form.get(`q${i}`);
    return v === null ? null : Number(v);
  });
  if (picks.some((p) => p === null)) return { error: "Answer every question before submitting." };

  const result = gradeQuiz(lesson.quiz, picks, lesson.passScore);
  const prev = (await memberStates(member.id)).get(lesson.id)?.quiz;
  const best = Math.max(result.score, Number(prev?.data.best ?? 0));
  const attempts = Number(prev?.data.attempts ?? 0) + 1;
  // A pass completes the step. A later failed retry never undoes an earlier pass.
  await setStep(member.id, lesson, "quiz", result.passed || isStepDone({ quiz: prev }, "quiz"), {
    best, total: result.total, attempts, lastScore: result.score,
  });
  refresh();
  return { result };
}

/** Ticks or unticks one practical-work checklist item. The step completes when every item is ticked. */
export async function toggleChecklist(form: FormData): Promise<void> {
  const { member, lesson } = await load(String(form.get("lessonId") ?? ""));
  const index = Number(form.get("index"));
  if (!lesson || !Number.isInteger(index) || index < 0 || index >= lesson.checklist.length) return;
  const prev = (await memberStates(member.id)).get(lesson.id)?.practical;
  const checked = new Set<number>((prev?.data.checked as number[] | undefined) ?? []);
  if (checked.has(index)) checked.delete(index); else checked.add(index);
  await setStep(member.id, lesson, "practical", checked.size === lesson.checklist.length, { checked: [...checked].sort((a, b) => a - b) });
  refresh();
}

/** Practical work with no checklist: the member confirms they did it. */
export async function markPractical(form: FormData): Promise<void> {
  const { member, lesson } = await load(String(form.get("lessonId") ?? ""));
  if (!lesson || !lesson.steps.includes("practical") || lesson.checklist.length > 0) return;
  await setStep(member.id, lesson, "practical", form.get("done") === "1");
  refresh();
}

export type GithubState = { error?: string; warning?: string; saved?: boolean; values?: { url: string; note: string } };

export async function saveGithubUpdate(_prev: GithubState, form: FormData): Promise<GithubState> {
  const { member, lesson } = await load(String(form.get("lessonId") ?? ""));
  if (!lesson || !lesson.steps.includes("github")) return { error: "This lesson has no GitHub update." };
  const note = String(form.get("note") ?? "").trim();
  const rawUrl = String(form.get("url") ?? "");
  const values = { url: rawUrl, note }; // handed back on errors so the form keeps what was typed
  if (note.length < 5) return { error: "Say in a sentence what you shipped today.", values };
  if (note.length > 500) return { error: "Keep the note under 500 characters.", values };
  const onboarding = await getOnboarding(member.id);
  const check = checkGithubUrl(rawUrl, onboarding?.github_username);
  if (!check.ok) return { error: check.error, values };
  await setStep(member.id, lesson, "github", true, { url: check.url, note });
  refresh();
  return {
    saved: true,
    values: { url: check.url, note },
    warning: check.ownerMatches === false
      ? `That link isn't under the GitHub username you gave at onboarding (@${onboarding?.github_username.replace(/^@/, "")}). Saved anyway.`
      : undefined,
  };
}

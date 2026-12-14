"use server";

import { revalidatePath } from "next/cache";
import { requireMember } from "@/lib/auth";
import { getOnboarding } from "@/lib/onboarding";
import { evidenceSummary, isTool, validateEvidence } from "@/lib/path-logic";
import { getPath, saveDayEvidence, saveTool, setDayTasks } from "@/lib/path";
import { memberStates } from "@/lib/progress";
import { dayLessonId } from "@/lib/path-logic";

const refresh = () => revalidatePath("/learn", "layout");

/** The member picks Claude Code or Codex. Their onboarding answer was only a default. */
export async function chooseTool(form: FormData): Promise<void> {
  const member = await requireMember();
  const tool = String(form.get("tool") ?? "");
  if (!isTool(tool)) return;
  await saveTool(member.id, tool);
  refresh();
}

/** Ticks or unticks one outcome task for a day. */
export async function toggleDayTask(form: FormData): Promise<void> {
  const member = await requireMember();
  const day = Number(form.get("day"));
  const index = Number(form.get("index"));
  const d = (await getPath()).days.find((x) => x.day === day);
  if (!d || !Number.isInteger(index) || index < 0 || index >= d.tasks.length) return;
  const prev = (await memberStates(member.id)).get(dayLessonId(day))?.practical;
  const checked = new Set<number>((prev?.data.checked as number[] | undefined) ?? []);
  if (checked.has(index)) checked.delete(index); else checked.add(index);
  await setDayTasks(member.id, day, [...checked], d.tasks.length);
  refresh();
}

export type EvidenceState = {
  error?: string;
  errors?: Record<string, string>;
  warnings?: string[];
  saved?: boolean;
  values?: Record<string, string>;
};

/** Saves the day's evidence. A new submission replaces the old one and clears any earlier mentor review. */
export async function submitEvidence(_prev: EvidenceState, form: FormData): Promise<EvidenceState> {
  const member = await requireMember();
  const day = Number(form.get("day"));
  const d = (await getPath()).days.find((x) => x.day === day);
  if (!d) return { error: "Unknown day." };
  const input = Object.fromEntries(d.evidence.fields.map((f) => [f.key, form.get(f.key)]));
  const onboarding = await getOnboarding(member.id);
  const result = validateEvidence(d.evidence.fields, input, onboarding?.github_username);
  if (!result.ok) return { errors: result.errors, values: result.values, error: "Fix the fields marked below." };
  await saveDayEvidence(member.id, day, result.values, evidenceSummary(d.evidence.fields, result.values));
  refresh();
  return { saved: true, values: result.values, warnings: result.warnings };
}

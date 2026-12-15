// Facts shown on the course landing page, derived from the lessons. Pure, unit-tested.
import type { LessonMeta } from "./content.ts";

/** "6 min", "1h 30m", "90 minutes" → minutes. Unknown formats count as 0. */
export function parseMinutes(s?: string): number {
  if (!s) return 0;
  const h = s.match(/(\d+(?:\.\d+)?)\s*h/i);
  const m = s.match(/(\d+)\s*m/i);
  if (!h && !m) {
    const bare = s.match(/^\s*(\d+)\s*$/);
    return bare ? Number(bare[1]) : 0;
  }
  return Math.round((h ? Number(h[1]) * 60 : 0) + (m ? Number(m[1]) : 0));
}

export function formatMinutes(total: number): string {
  if (total <= 0) return "";
  const h = Math.floor(total / 60), m = total % 60;
  return h ? `${h}h${m ? ` ${m}m` : ""}` : `${m}m`;
}

export function courseFacts(lessons: Pick<LessonMeta, "steps" | "duration" | "day">[]) {
  const count = (step: string) => lessons.filter((l) => (l.steps as string[]).includes(step)).length;
  return {
    days: new Set(lessons.map((l) => l.day)).size,
    lessons: lessons.length,
    videos: count("video"),
    quizzes: count("quiz"),
    projects: count("practical"),
    updates: count("github"),
    // Only total the durations when every lesson has one; a partial sum ("31m" for a 7-day course) misleads.
    minutes: lessons.length && lessons.every((l) => parseMinutes(l.duration) > 0)
      ? lessons.reduce((n, l) => n + parseMinutes(l.duration), 0)
      : 0,
  };
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Lines for the info card, skipping anything the course doesn't have. */
/** `totalDays`: the course length (COHORT.courseDays); if fewer days have lessons yet, say so. */
export function infoLines(f: ReturnType<typeof courseFacts>, level: string, totalDays = f.days): string[] {
  return [
    `Level: ${level}`,
    ...(f.minutes ? [`Duration: ${formatMinutes(f.minutes)} of lessons`] : []),
    f.days < totalDays ? `${totalDays} days · lessons for ${f.days} so far` : plural(totalDays, "day"),
    ...(f.videos ? [plural(f.videos, "video lesson")] : []),
    ...(f.quizzes ? [plural(f.quizzes, "daily quiz", "daily quizzes")] : []),
    ...(f.projects ? [plural(f.projects, "practical project")] : []),
    ...(f.updates ? [plural(f.updates, "GitHub update")] : []),
  ];
}

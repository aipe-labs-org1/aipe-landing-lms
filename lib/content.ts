import "server-only";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import matter from "gray-matter";
import { cache } from "react";
import { z } from "zod";
import { COHORT } from "./cohort";
import { splitSections } from "./sections";
import { stepsFor, type QuizQuestion, type StepKey } from "./steps";

const CONTENT_DIR = path.join(process.cwd(), "content");

const courseSchema = z.object({
  title: z.string(),
  short: z.string().optional(),
  description: z.string(),
  outcome: z.string(),
  order: z.number(),
  // Course landing page (#35). All optional; the page falls back to sensible defaults.
  level: z.string().default("Beginner to intermediate"),
  instructors: z.array(z.object({ name: z.string(), role: z.string().optional(), url: z.string().optional() })).default([]),
  learn: z.array(z.string()).default([]),
  about: z.string().optional(),
  audience: z.string().optional(),
  updated: z.string().optional(),
});

/** How lessons are classified. Used for the badge on a lesson and the /admin/content tracker. */
export const CATEGORIES = ["setup", "concepts", "build", "deploy", "launch", "demo"] as const;
export const STACKS = ["vercel-supabase", "firebase-gcp", "any"] as const;

const lessonFrontMatter = z.object({
  title: z.string(),
  day: z.number().int().min(1).max(COHORT.courseDays).optional(),
  order: z.number().default(1),
  type: z.enum(["text", "video"]).default("text"),
  videoId: z.string().optional(),
  duration: z.string().optional(),
  summary: z.string().optional(),
  /** What the lesson is about. Leave out and it shows as "unclassified" in /admin/content. */
  category: z.enum(CATEGORIES).optional(),
  /** Deployment stack the lesson assumes. */
  stack: z.enum(STACKS).optional(),
  /** "draft" = still being written or recorded (tracked in /admin/content). */
  status: z.enum(["draft", "ready"]).default("ready"),
  /** What the member can do after the day (shown on the course landing page). */
  objectives: z.array(z.string()).default([]),
  /** Daily quiz (#36). `answer` is the index into `options`. */
  quiz: z.array(z.object({
    q: z.string(),
    options: z.array(z.string()).min(2),
    answer: z.number().int().min(0),
    explain: z.string().optional(),
  })).default([]),
  /** Fraction of questions to get right to pass. */
  passScore: z.number().min(0).max(1).default(0.8),
  /** Practical work checklist (#37). */
  checklist: z.array(z.string()).default([]),
  /** Daily GitHub update (#38). Default: on when the day has practical work. */
  github: z.boolean().optional(),
  /** Downloads for the day (#39). Files live in content/<course>/assets/. */
  assets: z.array(z.object({
    title: z.string(),
    file: z.string().regex(/^[\w.-]+$/, "file must be a plain file name inside content/<course>/assets"),
    kind: z.enum(["pdf", "prompt", "skill", "template", "other"]).default("other"),
    description: z.string().optional(),
  })).default([]),
});

export type Course = z.infer<typeof courseSchema> & { slug: string; lessons: LessonMeta[] };
type FrontMatter = z.infer<typeof lessonFrontMatter>;
export type LessonMeta = Omit<FrontMatter, "day" | "quiz" | "checklist"> & {
  /** "<course>/<lesson>", the key used in lesson_progress */
  id: string;
  course: string;
  slug: string;
  day: number;
  /** The parts of this day, in order (video, content, quiz, practical, github). */
  steps: StepKey[];
  quizCount: number;
  checklistCount: number;
};
/** Full lesson. `quiz` carries the answers: keep it on the server. */
export type Lesson = LessonMeta & { body: string; practical: string | null; quiz: QuizQuestion[]; checklist: string[] };


/** File name convention: content/<course>/<day>-<slug>.mdx, e.g. 1-setup-and-claude-md.mdx */
function parseFileName(file: string): { day: number | null; slug: string } {
  const slug = file.replace(/\.mdx?$/, "");
  const m = slug.match(/^(\d+)-/);
  return { day: m ? Number(m[1]) : null, slug };
}

async function loadLessonFile(course: string, file: string): Promise<Lesson> {
  const raw = await readFile(path.join(CONTENT_DIR, course, file), "utf8");
  const { data, content } = matter(raw);
  const parsed = lessonFrontMatter.safeParse(data);
  if (!parsed.success) {
    throw new Error(`Bad front matter in content/${course}/${file}: ${parsed.error.message}`);
  }
  const { day: fileDay, slug } = parseFileName(file);
  const day = parsed.data.day ?? fileDay;
  if (!day) throw new Error(`content/${course}/${file}: no day (use "<day>-<slug>.mdx" or front matter "day")`);
  const { quiz, checklist, ...front } = parsed.data;
  const { content: body, practical } = splitSections(content);
  const steps = stepsFor({
    type: front.type, videoId: front.videoId, hasQuiz: quiz.length > 0,
    hasPractical: practical !== null || checklist.length > 0, github: front.github,
  });
  for (const [i, q] of quiz.entries()) {
    if (q.answer >= q.options.length) throw new Error(`content/${course}/${file}: quiz question ${i + 1} has answer ${q.answer} but only ${q.options.length} options`);
  }
  return {
    ...front, day, id: `${course}/${slug}`, course, slug, steps,
    quizCount: quiz.length, checklistCount: checklist.length,
    body, practical, quiz, checklist,
  };
}

/** Lesson without the body or quiz answers: safe to hand to client components. */
function toMeta(l: Lesson): LessonMeta {
  const { body: _b, practical: _p, quiz: _q, checklist: _c, ...meta } = l;
  return meta;
}

/** Every lesson, drafts included. Only for team pages such as /admin/content. */
export const getAllCourses = cache(async (): Promise<Course[]> => {
  const dirs = (await readdir(CONTENT_DIR, { withFileTypes: true })).filter((d) => d.isDirectory());
  const courses = await Promise.all(
    dirs.map(async (d) => {
      const meta = courseSchema.parse(
        JSON.parse(await readFile(path.join(CONTENT_DIR, d.name, "course.json"), "utf8")),
      );
      const files = (await readdir(path.join(CONTENT_DIR, d.name))).filter((f) => /\.mdx?$/.test(f));
      const lessons = (await Promise.all(files.map((f) => loadLessonFile(d.name, f))))
        .map(toMeta)
        .sort((a, b) => a.day - b.day || a.order - b.order || a.slug.localeCompare(b.slug));
      return { ...meta, slug: d.name, lessons };
    }),
  );
  return courses.sort((a, b) => a.order - b.order);
});

/**
 * Courses as members see them: draft lessons are left out, so they don't show in the
 * syllabus, can't be opened, and don't count towards progress. Use getAllCourses for team views.
 */
export const getCourses = cache(async (): Promise<Course[]> =>
  (await getAllCourses()).map((c) => ({ ...c, lessons: c.lessons.filter((l) => l.status !== "draft") })).filter((course) => course.lessons.length > 0),
);

/** `drafts: true` (team preview) includes draft lessons; members never get them. */
export async function getCourse(slug: string, opts: { drafts?: boolean } = {}): Promise<Course | null> {
  return (await (opts.drafts ? getAllCourses() : getCourses())).find((c) => c.slug === slug) ?? null;
}

export async function getLesson(course: string, slug: string, opts: { drafts?: boolean } = {}): Promise<Lesson | null> {
  const c = await getCourse(course, opts);
  const meta = c?.lessons.find((l) => l.slug === slug);
  if (!meta) return null;
  const file = (await readdir(path.join(CONTENT_DIR, course))).find((f) => f.replace(/\.mdx?$/, "") === slug);
  return file ? loadLessonFile(course, file) : null;
}

/** Lessons grouped as Day 1..courseDays (days with no lessons are included, empty). */
export function lessonsByDay(course: Course): { day: number; lessons: LessonMeta[] }[] {
  return Array.from({ length: COHORT.courseDays }, (_, i) => ({
    day: i + 1,
    lessons: course.lessons.filter((l) => l.day === i + 1),
  }));
}

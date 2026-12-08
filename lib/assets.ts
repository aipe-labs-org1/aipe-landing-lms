import "server-only";
import { getCourse, getLesson } from "./content";

/** Every file name listed in any lesson's `assets` for a course: the allow-list for downloads. */
export async function getLessonAssetsFor(courseSlug: string): Promise<Set<string>> {
  const course = await getCourse(courseSlug);
  const files = new Set<string>();
  if (!course) return files;
  for (const meta of course.lessons) {
    const lesson = await getLesson(course.slug, meta.slug);
    for (const a of lesson?.assets ?? []) files.add(a.file);
  }
  return files;
}

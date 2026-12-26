import { isAdmin } from "@/lib/env";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { requireOnboardedMember } from "@/lib/auth";
import { getLessonAssetsFor } from "@/lib/assets";
import { getCourse } from "@/lib/content";

// Lesson downloads (#39). Same gate as /learn. Only files listed in a lesson's `assets` are served,
// so a crafted name or course can't reach anything else.
const TYPES: Record<string, string> = {
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ".csv": "text/csv; charset=utf-8",
  ".pdf": "application/pdf",
  ".md": "text/markdown; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".json": "application/json",
  ".zip": "application/zip",
};

export async function GET(_req: Request, { params }: { params: Promise<{ course: string; file: string }> }) {
  const member = await requireOnboardedMember("/learn");
  const opts = { drafts: isAdmin(member.email) };
  const { course: slug, file } = await params;
  const course = await getCourse(slug, opts);
  if (!course || !(await getLessonAssetsFor(course.slug, opts)).has(file)) return new Response("Not found", { status: 404 });
  const data = await readFile(path.join(process.cwd(), "content", course.slug, "assets", file));
  return new Response(new Uint8Array(data), {
    headers: {
      "content-type": TYPES[path.extname(file).toLowerCase()] ?? "application/octet-stream",
      "content-disposition": `attachment; filename="${file}"`,
      "cache-control": "private, no-store",
    },
  });
}

import { notFound } from "next/navigation";
import { CourseLanding } from "@/components/lms/CourseLanding";
import { requireMember } from "@/lib/auth";
import { getCourse } from "@/lib/content";
import { courseProgress, memberProgressStates } from "@/lib/progress";
import { nextStep } from "@/lib/steps";

export async function generateMetadata({ params }: { params: Promise<{ course: string }> }) {
  const course = await getCourse((await params).course);
  return { title: course?.title ?? "Course" };
}

export default async function CoursePage({ params }: { params: Promise<{ course: string }> }) {
  const { course: slug } = await params;
  const member = await requireMember();
  const course = await getCourse(slug);
  if (!course) notFound();
  const states = await memberProgressStates(member.id, [course]);
  const p = courseProgress(course, states);

  // Continue at the first step not done yet; a finished course reopens at the top.
  const resume = course.lessons.find((l) => nextStep(l.steps, states.get(l.id)) !== null);
  const started = p.stepsDone > 0;
  const target = resume ?? course.lessons[0];
  const step = target ? nextStep(target.steps, states.get(target.id)) ?? target.steps[0] : null;

  return (
    <CourseLanding
      course={course}
      mode="member"
      states={states}
      progress={p}
      ctaHref={target ? `/learn/${target.id}${step ? `?step=${step}` : ""}` : "/learn"}
      ctaLabel={p.pct === 100 ? "Review the course" : started ? "Continue" : "Start the course"}
    />
  );
}

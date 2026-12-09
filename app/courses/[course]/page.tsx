import { notFound } from "next/navigation";
import { CourseLanding } from "@/components/lms/CourseLanding";
import { Topbar } from "@/components/Topbar";
import { getCourse, getCourses } from "@/lib/content";

// Public course page: what's in the course, no lesson content. Applying is the way in.
export async function generateStaticParams() {
  return (await getCourses()).map((c) => ({ course: c.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ course: string }> }) {
  const course = await getCourse((await params).course);
  if (!course) return {};
  return {
    title: course.title,
    description: course.description,
    openGraph: { title: `${course.title} · AIPE Labs`, description: course.description, url: `https://aipelabs.com/courses/${course.slug}` },
    alternates: { canonical: `https://aipelabs.com/courses/${course.slug}` },
  };
}

export default async function PublicCoursePage({ params }: { params: Promise<{ course: string }> }) {
  const course = await getCourse((await params).course);
  if (!course) notFound();
  return (
    <>
      <Topbar />
      <CourseLanding course={course} mode="public" ctaHref="/apply" ctaLabel="Apply for Cohort 1" />
    </>
  );
}

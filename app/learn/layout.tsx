import { Topbar } from "@/components/Topbar";
import { requireOnboardedMember } from "@/lib/auth";
import { isAdmin } from "@/lib/env";

// Every page under /learn needs a paid seat (or a team login). See lib/auth.ts.
export default async function LearnLayout({ children }: { children: React.ReactNode }) {
  const member = await requireOnboardedMember();
  return (
    <>
      {/* First stop for keyboard users: jumps past the top bar (and, on a lesson, the syllabus) to <main id="main">. QA #49. */}
      <a href="#main" className="skip-link">Skip to content</a>
      <Topbar email={member.email} admin={isAdmin(member.email)} />
      {children}
    </>
  );
}

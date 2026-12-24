import Link from "next/link";
import { canLogIn, sessionEmail } from "@/lib/auth";
import { isAdmin } from "@/lib/env";
import { ThemeToggle } from "./ThemeToggle";

/**
 * Site header. Pass `email` (and `admin`) when the page already knows the member; otherwise it
 * reads the session itself, so every page shows Log in vs. Log out correctly. A signed-in person
 * without a paid seat (e.g. signed in with Google before applying) sees Apply instead of course links.
 */
export async function Topbar({ email, admin }: { email?: string | null; admin?: boolean }) {
  let who = email;
  let isMember = true;
  if (who === undefined) {
    try {
      who = await sessionEmail();
      if (who) isMember = await canLogIn(who);
    } catch {
      who = null; // database unreachable: render the logged-out header rather than a 500
    }
  }
  const isTeam = admin ?? isAdmin(who);

  return (
    <header className="topbar">
      <div className="topbar-inner">
        <Link href={who && isMember ? "/learn" : "/"} className="logo">
          <span className="accent">AIPE</span> Labs
        </Link>
        <nav>
          {who && isMember && <Link href="/learn">Your path</Link>}
          {who && isMember && <Link href="/learn/toolkit">Toolkit</Link>}
          {who && !isMember && <Link href="/apply">Apply</Link>}
          {isTeam && <Link href="/admin/applications">Admin</Link>}
          <ThemeToggle />
          {who && <span className="small dim" title="Signed in as">{who}</span>}
          {who ? (
            <form action="/logout" method="post">
              <button className="linkbtn" type="submit">Log out</button>
            </form>
          ) : (
            <Link href="/login">Log in</Link>
          )}
        </nav>
      </div>
    </header>
  );
}

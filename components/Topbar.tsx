import Link from "next/link";
import { ThemeToggle } from "./ThemeToggle";

export function Topbar({ email, admin }: { email?: string | null; admin?: boolean }) {
  return (
    <header className="topbar">
      <div className="topbar-inner">
        <Link href={email ? "/learn" : "/"} className="logo">
          <span className="accent">AIPE</span> Labs
        </Link>
        <nav>
          {email && <Link href="/learn">Your path</Link>}
          {email && <Link href="/learn/toolkit">Toolkit</Link>}
          {admin && <Link href="/admin/applications">Admin</Link>}
          <ThemeToggle />
          {email ? (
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

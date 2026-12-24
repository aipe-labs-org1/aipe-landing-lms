import { NextResponse } from "next/server";
import { canLogIn, sessionEmail } from "@/lib/auth";

export const dynamic = "force-dynamic";

/** Who is signed in, for the static landing page's header. Reveals only the caller's own session. */
export async function GET() {
  try {
    const email = await sessionEmail();
    const member = email ? await canLogIn(email) : false;
    return NextResponse.json({ email, member }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ email: null, member: false }, { headers: { "Cache-Control": "no-store" } });
  }
}

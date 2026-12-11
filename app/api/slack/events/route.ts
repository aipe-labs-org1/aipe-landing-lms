import { NextResponse } from "next/server";
import { handleTeamJoin } from "@/lib/slack-onboarding";
import { verifySlackSignature } from "@/lib/slack";

// Slack app → Event Subscriptions: Request URL <APP_URL>/api/slack/events, bot event team_join.
// When someone joins the workspace with the email they paid with, they're added to the community
// and cohort channels. Signing secret (Basic Information) = SLACK_SIGNING_SECRET.
export async function POST(req: Request) {
  const raw = await req.text();
  const ok = verifySlackSignature(raw, {
    timestamp: req.headers.get("x-slack-request-timestamp"),
    signature: req.headers.get("x-slack-signature"),
  });
  if (!ok) return NextResponse.json({ error: "bad signature" }, { status: 401 });

  const body = JSON.parse(raw) as {
    type: string;
    challenge?: string;
    event?: { type: string; user?: { id: string; profile?: { email?: string } } };
  };
  if (body.type === "url_verification") return NextResponse.json({ challenge: body.challenge });
  // Slack retries if we're slow; the add is idempotent, so a retry is harmless.
  if (body.type === "event_callback" && body.event?.type === "team_join" && body.event.user) {
    const result = await handleTeamJoin(body.event.user.profile?.email, body.event.user.id);
    return NextResponse.json({ ok: true, result });
  }
  return NextResponse.json({ ok: true, ignored: body.event?.type ?? body.type });
}

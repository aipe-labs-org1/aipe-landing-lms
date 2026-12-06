import { NextResponse } from "next/server";
import { recordEmailDelivery } from "@/lib/applications";
import { TRACKED_EVENTS, verifyResendWebhook, type ResendWebhookEvent } from "@/lib/resend-webhook";

// Resend → Webhooks → Add endpoint: URL <APP_URL>/api/resend/webhook, events email.delivered,
// email.bounced and email.complained. Signing secret (whsec_…) = RESEND_WEBHOOK_SECRET.
export async function POST(req: Request) {
  const raw = await req.text();
  const headers = {
    id: req.headers.get("svix-id"),
    timestamp: req.headers.get("svix-timestamp"),
    signature: req.headers.get("svix-signature"),
  };
  if (!verifyResendWebhook(raw, headers)) {
    return NextResponse.json({ error: "bad signature" }, { status: 400 });
  }

  const event = JSON.parse(raw) as ResendWebhookEvent;
  const status = TRACKED_EVENTS[event.type];
  if (!status || !event.data?.email_id) return NextResponse.json({ received: true, ignored: event.type });

  const result = await recordEmailDelivery({
    deliveryId: headers.id!,
    emailId: event.data.email_id,
    status,
    to: event.data.to,
    bounce: event.data.bounce,
  });
  return NextResponse.json({ received: true, result });
}

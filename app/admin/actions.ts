"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { acceptApplication, rejectApplication, resendFailedEmail, resendPaymentEmail, retrySlack, revokeMember } from "@/lib/applications";
import { setupSlackChannels, syncSlackMembers } from "@/lib/slack-onboarding";
import { describeSlackError, slackConfigured } from "@/lib/slack";
import { requireAdmin } from "@/lib/auth";
import { isEmailKind } from "@/lib/email-status";
import type { SlackStep } from "@/lib/slack-flow";

const isSlackStep = (s: string): s is SlackStep => s === "invite" || s === "community" || s === "cohort";

export async function decide(form: FormData): Promise<void> {
  const actor = await requireAdmin();
  const id = String(form.get("id") ?? "");
  const action = String(form.get("action") ?? "");
  const tab = String(form.get("tab") ?? "");

  const [verb, kind = ""] = action.split(":");
  const result =
    verb === "resend_email" ? (isEmailKind(kind) ? await resendFailedEmail(id, kind, actor) : { ok: false as const, error: "Unknown email." })
    : action === "accept" ? await acceptApplication(id, actor)
    : action === "reject" ? await rejectApplication(id, actor)
    : action === "resend" ? await resendPaymentEmail(id, actor)
    : verb === "slack_retry" ? (isSlackStep(kind || "invite") ? await retrySlack(id, actor, (kind || "invite") as SlackStep) : { ok: false as const, error: "Unknown Slack step." })
    : action === "revoke" ? await revokeMember(id, actor)
    : { ok: false as const, error: "Unknown action." };

  revalidatePath("/admin/applications");
  const params = new URLSearchParams(tab ? { status: tab } : {});
  if (!result.ok) params.set("error", result.error);
  else params.set("done", verb);
  redirect(`/admin/applications?${params}`);
}

/** Admin Slack panel: create/find the channels, or retry every paid member not yet in them (#31). */
export async function slackAdmin(form: FormData): Promise<void> {
  const actor = await requireAdmin();
  const action = String(form.get("action") ?? "");
  const params = new URLSearchParams({ status: String(form.get("tab") ?? "paid") });
  try {
    if (!slackConfigured()) throw new Error("SLACK_BOT_TOKEN is not set.");
    if (action === "setup") {
      const r = await setupSlackChannels();
      params.set("note", r.created.length ? `Created ${r.created.map((n) => "#" + n).join(", ")}.` : "Slack channels exist and the bot is in both.");
    } else if (action === "sync") {
      const r = await syncSlackMembers(actor);
      params.set("note", `Slack sync: ${r.joined} in both channels, ${r.pending + r.invited} not in the workspace yet, ${r.failed} failed.`);
    } else throw new Error("Unknown action.");
  } catch (err) {
    params.set("error", describeSlackError(err));
  }
  revalidatePath("/admin/applications");
  redirect(`/admin/applications?${params}`);
}

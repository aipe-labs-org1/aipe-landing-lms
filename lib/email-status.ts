// Email status per application, worked out from its event log (cohort.application_events).
// Pure so it can be unit tested; the admin page and the resend action both use it.

export type EmailEvent = { action: string; created_at: Date | string; detail?: Record<string, unknown> | null };

/** Email kinds the admin can send again. Keys match the `email_sent:<kind>` actions. */
export const RESENDABLE_KINDS = ["received", "team_alert", "payment_link", "rejection", "welcome"] as const;
export type EmailKind = (typeof RESENDABLE_KINDS)[number];

export const KIND_LABEL: Record<EmailKind, string> = {
  received: "application received",
  team_alert: "team alert",
  payment_link: "payment link",
  rejection: "rejection",
  welcome: "welcome",
};

export type EmailStatus = {
  /** Kinds whose latest attempt failed (no later successful send). */
  failed: { kind: EmailKind; error: string | null }[];
  /** Addresses Resend reported as bounced or complained, newest first. */
  bounced: { kind: string; to: string; type: "bounced" | "complained"; reason: string | null }[];
};

export function emailStatus(events: EmailEvent[]): EmailStatus {
  const sorted = [...events].sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
  const latest = new Map<string, EmailEvent>();
  const bounced: EmailStatus["bounced"] = [];
  for (const e of sorted) {
    const m = /^email_(sent|failed|bounced|complained):(.+)$/.exec(e.action);
    if (!m) continue;
    const [, what, kind] = m;
    if (what === "sent" || what === "failed") latest.set(kind, e);
    else {
      const to = e.detail?.to;
      const bounce = e.detail?.bounce as { message?: string } | undefined;
      bounced.unshift({
        kind,
        to: Array.isArray(to) ? to.join(", ") : String(to ?? ""),
        type: what as "bounced" | "complained",
        reason: bounce?.message ?? null,
      });
    }
  }
  const failed: EmailStatus["failed"] = [];
  for (const [kind, e] of latest) {
    if (e.action.startsWith("email_failed:") && (RESENDABLE_KINDS as readonly string[]).includes(kind)) {
      failed.push({ kind: kind as EmailKind, error: (e.detail?.error as string | undefined) ?? null });
    }
  }
  return { failed, bounced };
}

export function isEmailKind(k: string): k is EmailKind {
  return (RESENDABLE_KINDS as readonly string[]).includes(k);
}

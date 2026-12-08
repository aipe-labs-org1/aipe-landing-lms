import Link from "next/link";
import { expireStale, listApplications, seatCounts, type Status } from "@/lib/applications";
import { COHORT, formatDate } from "@/lib/cohort";
import { emailStatus, KIND_LABEL } from "@/lib/email-status";
import { slackChannelUrl, slackConfigured, slackStatus, type SlackStatus } from "@/lib/slack";
import { storedSlackChannels } from "@/lib/slack-onboarding";
import { decide, slackAdmin } from "../actions";

export const dynamic = "force-dynamic";

type Row = { status: Status; mail: ReturnType<typeof emailStatus>; slack: SlackStatus };
const emailProblem = (a: Row) => a.mail.failed.length > 0 || a.mail.bounced.length > 0;

const TABS: { key: string; label: string; match: (a: Row) => boolean }[] = [
  { key: "todo", label: "To review", match: (a) => a.status === "submitted" },
  { key: "accepted", label: "Awaiting payment", match: (a) => a.status === "accepted" },
  { key: "paid", label: "Paid", match: (a) => a.status === "paid" },
  { key: "waitlist", label: "Waitlist", match: (a) => a.status === "waitlist" },
  { key: "closed", label: "Rejected / expired / refunded", match: (a) => ["rejected", "expired", "refunded"].includes(a.status) },
  { key: "problem", label: "Refund needed", match: (a) => a.status === "refund_needed" },
  { key: "email", label: "Email problems", match: emailProblem },
  { key: "slack", label: "Not in Slack", match: (a) => a.status === "paid" && a.slack.state !== "added" },
  { key: "all", label: "All", match: () => true },
];

const OVERDUE_HOURS = 36;
const DONE_TEXT: Record<string, string> = {
  accept: "Accepted. Payment email sent.",
  reject: "Rejected. Email sent.",
  resend: "Payment email sent again.",
  resend_email: "Email sent again.",
  slack_retry: "Added to the Slack channels.",
  revoke: "Access revoked: LMS login removed, seat freed, removed from the cohort Slack channel. Refund the payment in Razorpay.",
};

const SLACK_TEXT: Record<SlackStatus["state"], string> = {
  added: "In Slack channels",
  pending: "Not in Slack workspace yet (invite link sent)",
  failed: "Slack add failed",
  removed: "Removed from Slack",
  none: "Not added to Slack yet",
};

function ago(d: Date): string {
  const h = Math.floor((Date.now() - new Date(d).getTime()) / 36e5);
  return h < 1 ? "just now" : h < 48 ? `${h}h ago` : `${Math.floor(h / 24)}d ago`;
}

export default async function ApplicationsPage({
  searchParams,
}: { searchParams: Promise<{ status?: string; error?: string; done?: string; note?: string }> }) {
  const { status = "todo", error, done, note } = await searchParams;
  await expireStale();
  const [rawApps, seats, channels] = await Promise.all([listApplications(), seatCounts(), storedSlackChannels().catch(() => [])]);
  const apps = rawApps.map((a) => ({ ...a, mail: emailStatus(a.events), slack: slackStatus(a.events) }));
  const slackOn = slackConfigured();
  const notInSlack = apps.filter((a) => a.status === "paid" && a.slack.state !== "added").length;
  const tab = TABS.find((t) => t.key === status) ?? TABS[0];
  const rows = apps.filter((a) => tab.match(a));
  const overdue = apps.filter((a) => a.status === "submitted" && Date.now() - new Date(a.created_at).getTime() > OVERDUE_HOURS * 36e5).length;
  const full = seats.taken >= COHORT.seatCap;
  const mailProblems = apps.filter(emailProblem).length;

  return (
    <main className="page">
      <div className="row" style={{ justifyContent: "space-between" }}>
        <h1 style={{ marginBottom: 0 }}>Applications</h1>
        <span className="row" style={{ gap: 16 }}>
          <Link href="/admin/onboarding" className="small">Onboarding →</Link>
          <Link href="/admin/progress" className="small">Member progress →</Link>
          <Link href="/admin/content" className="small">Content →</Link>
        </span>
      </div>

      <div className="stats">
        <div className="stat"><strong>{seats.paid} / {seats.cap}</strong><span>seats paid</span></div>
        <div className="stat"><strong>{seats.accepted}</strong><span>accepted, awaiting payment</span></div>
        <div className="stat"><strong>{seats.left}</strong><span>seats left to offer</span></div>
        <div className="stat"><strong style={{ color: overdue ? "var(--amber)" : undefined }}>{overdue}</strong><span>waiting over {OVERDUE_HOURS}h</span></div>
        <div className="stat"><strong style={{ color: mailProblems ? "var(--amber)" : undefined }}>{mailProblems}</strong><span>with email problems</span></div>
      </div>

      {error && <div className="notice err" style={{ marginBottom: 16 }}>{error}</div>}
      {done && DONE_TEXT[done] && <div className="notice ok" style={{ marginBottom: 16 }}>{DONE_TEXT[done]}</div>}
      {note && <div className="notice ok" style={{ marginBottom: 16 }}>{note}</div>}

      <form action={slackAdmin} className="card row" style={{ marginBottom: 16, gap: 12, flexWrap: "wrap", alignItems: "center" }}>
        <input type="hidden" name="tab" value={tab.key} />
        <strong>Slack</strong>
        {!slackOn ? (
          <span className="small muted">Off: set SLACK_BOT_TOKEN to add paid members to channels automatically. Until then the welcome email only carries SLACK_INVITE_URL.</span>
        ) : (
          <>
            <span className="small muted">
              {channels.length
                ? channels.map((c) => <a key={c.name} href={slackChannelUrl(c.channel_id)} style={{ marginRight: 10 }}>#{c.name}</a>)
                : "No channels yet."}
            </span>
            <span className="small" style={{ color: notInSlack ? "var(--amber)" : undefined }}>{notInSlack} paid not in Slack</span>
            <button className="btn sm ghost" name="action" value="setup">{channels.length ? "Check channels" : "Create channels"}</button>
            <button className="btn sm ghost" name="action" value="sync" disabled={!notInSlack}>Sync Slack</button>
          </>
        )}
      </form>
      {full && <div className="notice warn" style={{ marginBottom: 16 }}>Every seat is paid or held. Accepting more is blocked until someone&apos;s payment window expires.</div>}

      <nav className="tabs">
        {TABS.map((t) => (
          <Link key={t.key} href={`/admin/applications?status=${t.key}`} aria-current={t.key === tab.key ? "page" : undefined}>
            {t.label} ({apps.filter((a) => t.match(a)).length})
          </Link>
        ))}
      </nav>

      {rows.length === 0 ? (
        <p className="muted">Nothing here.</p>
      ) : (
        <div className="table-scroll">
          <table className="data">
            <thead>
              <tr><th>Applicant</th><th>Building</th><th>Submitted</th><th>Status</th><th>Actions</th></tr>
            </thead>
            <tbody>
              {rows.map((a) => {
                const late = a.status === "submitted" && Date.now() - new Date(a.created_at).getTime() > OVERDUE_HOURS * 36e5;
                return (
                  <tr key={a.id} className={late ? "overdue" : undefined}>
                    <td>
                      <strong>{a.name}</strong>
                      <div className="small"><a href={`mailto:${a.email}`}>{a.email}</a></div>
                      <div className="small dim"><a href={`tel:${a.phone}`} style={{ color: "inherit" }}>{a.phone}</a></div>
                    </td>
                    <td className="build">{a.building}</td>
                    <td style={{ whiteSpace: "nowrap" }}>
                      {formatDate(new Date(a.created_at).toISOString())}
                      <div className="small dim">{ago(a.created_at)}</div>
                      {late && <div className="overdue-tag">Decide now: 48h promise</div>}
                    </td>
                    <td>
                      <span className={`pill ${a.status}`}>{a.status.replace("_", " ")}</span>
                      {a.status === "accepted" && a.pay_deadline && (
                        <div className="small dim">pay by {formatDate(new Date(a.pay_deadline).toISOString(), true)}</div>
                      )}
                      {a.razorpay_payment_id && <div className="small dim">{a.razorpay_payment_id}</div>}
                      {a.status === "paid" && slackOn && (
                        <div className="small" style={{ color: a.slack.state === "added" ? "var(--green)" : "var(--amber)" }} title={a.slack.error ?? undefined}>
                          {SLACK_TEXT[a.slack.state]}
                        </div>
                      )}
                      {a.mail.failed.map((f) => (
                        <div key={f.kind} className="small" style={{ color: "var(--amber)" }} title={f.error ?? undefined}>
                          {KIND_LABEL[f.kind]} email failed
                        </div>
                      ))}
                      {a.mail.bounced.map((b, i) => (
                        <div key={i} className="small" style={{ color: "var(--amber)" }} title={b.reason ?? undefined}>
                          {b.type}: {b.to} ({b.kind.replace("_", " ")}). Reach them another way
                        </div>
                      ))}
                      <details className="log">
                        <summary>log ({a.events.length})</summary>
                        {a.events.map((e, i) => (
                          <div key={i}>{new Date(e.created_at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} · {e.action} · {e.actor}</div>
                        ))}
                      </details>
                    </td>
                    <td>
                      <form action={decide} className="actions">
                        <input type="hidden" name="id" value={a.id} />
                        <input type="hidden" name="tab" value={tab.key} />
                        {["submitted", "waitlist", "rejected", "expired"].includes(a.status) && (
                          <button className="btn sm" name="action" value="accept" disabled={full}>Accept</button>
                        )}
                        {["submitted", "waitlist", "accepted", "expired"].includes(a.status) && (
                          <button className="btn sm danger" name="action" value="reject">Reject</button>
                        )}
                        {a.status === "accepted" && (
                          <button className="btn sm ghost" name="action" value="resend">Resend link</button>
                        )}
                        {a.status === "paid" && slackOn && a.slack.state !== "added" && (
                          <button className="btn sm ghost" name="action" value="slack_retry">Retry Slack</button>
                        )}
                        {(a.status === "paid" || a.status === "refund_needed") && (
                          <details className="small">
                            <summary>Refunded?</summary>
                            <p className="dim">Refund in Razorpay first. This removes their LMS login, frees the seat and removes them from the cohort Slack channel.</p>
                            <button className="btn sm danger" name="action" value="revoke">Revoke access</button>
                          </details>
                        )}
                        {a.mail.failed.filter((f) => !(f.kind === "payment_link" && a.status === "accepted")).map((f) => (
                          <button key={f.kind} className="btn sm ghost" name="action" value={`resend_email:${f.kind}`}>
                            Resend {KIND_LABEL[f.kind]}
                          </button>
                        ))}
                      </form>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </main>
  );
}

import "server-only";

export type Email = {
  to: string | string[];
  subject: string;
  text: string;
  /** Resend keeps a key for 24h: a second send with the same key and payload is not delivered again. */
  idempotencyKey?: string;
};

export type SendResult = { ok: boolean; id?: string; error?: string; attempts?: number };

export type SendOptions = {
  /** Waits before retry 1, 2, … Its length is the number of retries. */
  retryDelaysMs?: number[];
  timeoutMs?: number;
};

const RESEND_URL = "https://api.resend.com/emails";
const DEFAULT_RETRY_DELAYS_MS = [500, 2000];
const DEFAULT_TIMEOUT_MS = 10_000;
const DEV_FROM = "AIPE Labs <onboarding@resend.dev>";

/** Production and Vercel previews must really send. Only local dev may print to the log instead. */
function mustSend(): boolean {
  return process.env.NODE_ENV === "production" && process.env.EMAIL_LOG_ONLY !== "1";
}

/**
 * Sends through Resend's HTTP API with a timeout, an idempotency key and retries on 429, 5xx and
 * network errors (never on other 4xx). Never throws: callers log the result and carry on, so a failed
 * email can't break apply, accept or pay.
 *
 * Without RESEND_API_KEY: local dev prints the email to the server log so magic links and payment links
 * can be copied from there. In production that is an error, returned as a failed send.
 */
export async function sendEmail(email: Email, opts: SendOptions = {}): Promise<SendResult> {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;
  const replyTo = process.env.EMAIL_REPLY_TO;
  const to = Array.isArray(email.to) ? email.to : [email.to];

  if (!key || (!from && mustSend())) {
    if (mustSend()) {
      const error = `${!key ? "RESEND_API_KEY" : "EMAIL_FROM"} is not set; email not sent`;
      console.error(`[email] ${error}. To: ${to.join(", ")} · ${email.subject}`);
      return { ok: false, error, attempts: 0 };
    }
    console.log(`\n--- email (RESEND_API_KEY not set) ---\nTo: ${to.join(", ")}\nSubject: ${email.subject}\n\n${email.text}\n---\n`);
    return { ok: true, id: "logged", attempts: 0 };
  }

  const headers: Record<string, string> = { Authorization: `Bearer ${key}`, "Content-Type": "application/json" };
  if (email.idempotencyKey) headers["Idempotency-Key"] = email.idempotencyKey.slice(0, 256);
  const body = JSON.stringify({
    from: from ?? DEV_FROM,
    to,
    subject: email.subject,
    text: email.text,
    ...(replyTo ? { reply_to: replyTo } : {}),
  });

  const delays = opts.retryDelaysMs ?? DEFAULT_RETRY_DELAYS_MS;
  let error = "not sent";
  for (let attempt = 1; attempt <= delays.length + 1; attempt++) {
    if (attempt > 1) await sleep(delays[attempt - 2]);
    let retryable: boolean;
    try {
      const res = await fetch(RESEND_URL, {
        method: "POST",
        headers,
        body,
        signal: AbortSignal.timeout(opts.timeoutMs ?? DEFAULT_TIMEOUT_MS),
      });
      const json = (await res.json().catch(() => ({}))) as { id?: string; message?: string; name?: string };
      if (res.ok) return { ok: true, id: json.id, attempts: attempt };
      error = `HTTP ${res.status}: ${json.message ?? json.name ?? res.statusText}`;
      // 409 concurrent_idempotent_requests: the same key is still in flight, so asking again is safe.
      retryable = res.status === 429 || res.status >= 500 || (res.status === 409 && json.name === "concurrent_idempotent_requests");
    } catch (err) {
      error = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
      retryable = true; // network error or timeout; the idempotency key stops a double send
    }
    if (!retryable) return { ok: false, error, attempts: attempt };
  }
  console.error(`[email] gave up after ${delays.length + 1} attempts. To: ${to.join(", ")} · ${email.subject} · ${error}`);
  return { ok: false, error, attempts: delays.length + 1 };
}

function sleep(ms: number) {
  return ms > 0 ? new Promise((r) => setTimeout(r, ms)) : Promise.resolve();
}

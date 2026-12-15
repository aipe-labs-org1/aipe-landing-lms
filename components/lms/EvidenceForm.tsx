"use client";

import { useActionState } from "react";
import { submitEvidence, type EvidenceState } from "@/app/learn/path/actions";
import type { EvidenceField, EvidenceStatus } from "@/lib/path-logic";

/** The day's evidence: a few labelled fields (links or short notes). Saved values come back on every render. */
export function EvidenceForm({ day, fields, saved, status, reviewNote }: {
  day: number;
  fields: EvidenceField[];
  saved: Record<string, string>;
  status: EvidenceStatus;
  reviewNote?: string | null;
}) {
  const [state, action, pending] = useActionState<EvidenceState, FormData>(submitEvidence, {});
  const values = state.values ?? saved;
  return (
    <form action={action} className="stack" style={{ gap: 16, maxWidth: 620 }}>
      <input type="hidden" name="day" value={day} />
      {fields.map((f) => {
        const id = `ev-${day}-${f.key}`;
        const err = state.errors?.[f.key];
        const hint = f.help ?? (f.kind === "github" ? "A link on github.com." : f.kind === "url" ? "A public link that starts with https://" : undefined);
        return (
          <div key={f.key}>
            <label htmlFor={id} className="field-label">{f.label}{!f.required && <span className="dim"> (optional)</span>}</label>
            {f.kind === "text" ? (
              <textarea id={id} name={f.key} rows={4} maxLength={1500} defaultValue={values[f.key] ?? ""} aria-invalid={!!err} aria-describedby={err ? `${id}-err` : undefined} />
            ) : (
              <input id={id} name={f.key} type="url" inputMode="url" defaultValue={values[f.key] ?? ""}
                placeholder={f.kind === "github" ? "https://github.com/you/project/…" : "https://"} aria-invalid={!!err} aria-describedby={err ? `${id}-err` : undefined} />
            )}
            {err ? <p className="form-error" id={`${id}-err`} role="alert">{err}</p> : hint && <p className="small dim">{hint}</p>}
          </div>
        );
      })}
      {state.error && !state.errors && <p className="form-error" role="alert">{state.error}</p>}
      {state.saved && <p className="quiz-score pass" role="status">Saved. The team will look at it.</p>}
      {state.warnings?.map((w) => <p key={w} className="small" style={{ color: "var(--amber)" }}>{w}</p>)}
      {status === "reviewed" && !state.saved && (
        <p className="small" style={{ color: "var(--green)" }}>
          Reviewed by the team{reviewNote ? `: ${reviewNote}` : "."} Saving again sends it for review again.
        </p>
      )}
      <div>
        <button className="btn" type="submit" disabled={pending}>
          {pending ? "Saving…" : status === "none" ? "Submit evidence" : "Update evidence"}
        </button>
      </div>
    </form>
  );
}

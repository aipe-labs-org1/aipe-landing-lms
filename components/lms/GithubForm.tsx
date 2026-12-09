"use client";

import { useActionState } from "react";
import { saveGithubUpdate, type GithubState } from "@/app/learn/actions";

export function GithubForm({ lessonId, url, note, done }: { lessonId: string; url?: string; note?: string; done: boolean }) {
  const [state, action, pending] = useActionState<GithubState, FormData>(saveGithubUpdate, {});
  return (
    <form action={action} className="stack" style={{ gap: 14, maxWidth: 560 }}>
      <input type="hidden" name="lessonId" value={lessonId} />
      <div>
        <label htmlFor="gh-url" className="field-label">Link to what you shipped</label>
        <input id="gh-url" name="url" type="url" required defaultValue={state.values?.url ?? url} placeholder="https://github.com/you/project/commit/…" />
        <p className="small dim">A commit, pull request, branch or repo on GitHub.</p>
      </div>
      <div>
        <label htmlFor="gh-note" className="field-label">What did you ship today?</label>
        <textarea id="gh-note" name="note" required rows={3} maxLength={500} defaultValue={state.values?.note ?? note} placeholder="One or two sentences. What works now that didn't this morning?" />
      </div>
      {state.error && <p className="form-error" role="alert">{state.error}</p>}
      {state.saved && <p className="quiz-score pass" role="status">Saved. Post the same link in #daily-ships.</p>}
      {state.warning && <p className="small" style={{ color: "var(--amber)" }}>{state.warning}</p>}
      <div><button className="btn" type="submit" disabled={pending}>{pending ? "Saving…" : done ? "Update" : "Post update"}</button></div>
    </form>
  );
}

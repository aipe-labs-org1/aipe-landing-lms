"use client";

import { useActionState } from "react";
import { ONBOARDING_OPTIONS } from "@/lib/validation";
import { submitOnboarding, type OnboardingState } from "./actions";

const LABELS: Record<keyof typeof ONBOARDING_OPTIONS, string> = {
  background: "Your coding background",
  stage: "Where is your product today?",
  ai_tool: "Which AI coding tool will you build with? You follow one route for your 14 days and can switch later.",
  stack: "Where do you want to deploy? Vercel + Supabase is the supported cohort stack.",
  os: "Your computer",
  ai_plan: "Do you have a paid AI plan?",
};

export function OnboardingForm({ defaults }: { defaults: Record<string, string> }) {
  const [state, action, pending] = useActionState<OnboardingState, FormData>(submitOnboarding, {});
  const v = { ...defaults, ...(state.values ?? {}) };
  const e = state.errors ?? {};

  return (
    <form action={action} className="stack" noValidate>
      {state.formError && <div className="notice err">{state.formError}</div>}

      <div className="field">
        <label htmlFor="idea">What will you ship in the 14 days?</label>
        <textarea id="idea" name="idea" required maxLength={500} defaultValue={v.idea}
          aria-invalid={!!e.idea} aria-describedby={e.idea ? "idea-error" : "idea-hint"} />
        {e.idea ? <span className="error" id="idea-error">{e.idea}</span>
          : <span className="hint" id="idea-hint">1–2 lines. You can sharpen it with the team on Day 1.</span>}
      </div>

      <div className="field">
        <label htmlFor="github_username">GitHub username</label>
        <input id="github_username" name="github_username" autoComplete="off" required defaultValue={v.github_username}
          aria-invalid={!!e.github_username} aria-describedby={e.github_username ? "gh-error" : "gh-hint"} />
        {e.github_username ? <span className="error" id="gh-error">{e.github_username}</span>
          : <span className="hint" id="gh-hint">You'll manage your build as GitHub issues. We'll invite you to the cohort repo.</span>}
      </div>

      {(Object.keys(ONBOARDING_OPTIONS) as (keyof typeof ONBOARDING_OPTIONS)[]).map((k) => (
        <div className="field" key={k}>
          <label htmlFor={k}>{LABELS[k]}</label>
          <select id={k} name={k} required defaultValue={v[k] ?? ""} aria-invalid={!!e[k]}
            aria-describedby={e[k] ? `${k}-error` : undefined}>
            <option value="" disabled>Choose…</option>
            {ONBOARDING_OPTIONS[k].map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
          {e[k] && <span className="error" id={`${k}-error`}>{e[k]}</span>}
        </div>
      ))}

      <div className="field">
        <label htmlFor="notes">Anything else we should know? (optional)</label>
        <textarea id="notes" name="notes" maxLength={500} defaultValue={v.notes} />
        {e.notes && <span className="error">{e.notes}</span>}
      </div>

      <button className="btn" type="submit" disabled={pending}>{pending ? "Saving…" : "Save and start learning"}</button>
    </form>
  );
}

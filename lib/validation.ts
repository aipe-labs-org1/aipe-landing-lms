import { z } from "zod";

/** Strips spaces, dashes and brackets; adds +91 to a bare 10-digit Indian mobile number. */
export function normalizePhone(raw: string): string {
  let p = raw.replace(/[\s\-().]/g, "");
  if (/^0?[6-9]\d{9}$/.test(p)) p = "+91" + p.replace(/^0/, "");
  if (/^91[6-9]\d{9}$/.test(p)) p = "+" + p;
  return p;
}

export const applicationSchema = z.object({
  name: z.string().trim().min(2, "Enter your name.").max(100, "Keep it under 100 characters."),
  email: z.string().trim().toLowerCase().pipe(z.email("Enter a valid email address.")),
  phone: z
    .string()
    .transform(normalizePhone)
    // +91 numbers get the India-specific message, so a short Indian number isn't told to "add a country code".
    .refine((p) => p.startsWith("+91") || /^\+\d{8,15}$/.test(p), "Enter a phone number with country code, e.g. +91 98765 43210.")
    .refine((p) => !p.startsWith("+91") || /^\+91[6-9]\d{9}$/.test(p), "Indian mobile numbers have 10 digits after +91."),
  building: z
    .string()
    .trim()
    .min(10, "Tell us in a line or two what you'll build.")
    .max(500, "Keep it to 1–2 lines (500 characters)."),
});

export type ApplicationInput = z.infer<typeof applicationSchema>;
export type FieldErrors = Partial<Record<keyof ApplicationInput, string>>;

export function validateApplication(data: Record<string, unknown>):
  | { ok: true; value: ApplicationInput }
  | { ok: false; errors: FieldErrors } {
  const r = applicationSchema.safeParse(data);
  if (r.success) return { ok: true, value: r.data };
  const errors: FieldErrors = {};
  for (const issue of r.error.issues) {
    const key = issue.path[0] as keyof ApplicationInput;
    errors[key] ??= issue.message;
  }
  return { ok: false, errors };
}

// ---- Onboarding (after payment) ----

export const ONBOARDING_OPTIONS = {
  background: [
    ["non-technical", "I don't write code"],
    ["some-code", "I've written some code"],
    ["developer", "I'm a developer"],
  ],
  stage: [
    ["idea", "Just an idea"],
    ["prototype", "A prototype or demo"],
    ["built", "Built, not launched"],
    ["live", "Already live"],
  ],
  ai_tool: [
    ["claude", "Claude Code"],
    ["codex", "Codex"],
    ["both", "Not sure yet, I'll choose on Day 1"],
  ],
  stack: [
    ["vercel-supabase", "Vercel + Supabase"],
    ["firebase-gcp", "Firebase + Google Cloud (elective, limited support)"],
    ["unsure", "Not sure yet, advise me"],
  ],
  os: [
    ["mac", "macOS"],
    ["windows", "Windows"],
    ["linux", "Linux"],
  ],
  ai_plan: [
    ["claude", "Claude (paid)"],
    ["chatgpt", "ChatGPT (paid)"],
    ["both", "Both"],
    ["none", "Neither yet"],
  ],
} as const;

const oneOf = <K extends keyof typeof ONBOARDING_OPTIONS>(k: K) =>
  z.enum(ONBOARDING_OPTIONS[k].map(([v]) => v) as [string, ...string[]], { error: "Choose one." });

/** Accepts "@name", "name" or a github.com URL; returns the bare username (or the input if unrecognisable). */
export function normalizeGithub(raw: string): string {
  return raw.trim().replace(/^https?:\/\/(www\.)?github\.com\//i, "").replace(/^@/, "").replace(/\/.*$/, "");
}

export const onboardingSchema = z.object({
  github_username: z
    .string()
    .transform(normalizeGithub)
    .refine((u) => /^[a-z\d](?:[a-z\d]|-(?=[a-z\d])){0,38}$/i.test(u), "Enter your GitHub username (create a free account at github.com if you don't have one)."),
  background: oneOf("background"),
  idea: z.string().trim().min(10, "Tell us in a line or two what you'll ship.").max(500, "Keep it to 1–2 lines (500 characters)."),
  stage: oneOf("stage"),
  ai_tool: oneOf("ai_tool"),
  stack: oneOf("stack"),
  os: oneOf("os"),
  ai_plan: oneOf("ai_plan"),
  notes: z.string().trim().max(500, "Keep it under 500 characters.").optional().transform((v) => v || undefined),
});

export type OnboardingInput = z.infer<typeof onboardingSchema>;
export type OnboardingErrors = Partial<Record<keyof OnboardingInput, string>>;

export function validateOnboarding(data: Record<string, unknown>):
  | { ok: true; value: OnboardingInput }
  | { ok: false; errors: OnboardingErrors } {
  const r = onboardingSchema.safeParse(data);
  if (r.success) return { ok: true, value: r.data };
  const errors: OnboardingErrors = {};
  for (const issue of r.error.issues) {
    const key = issue.path[0] as keyof OnboardingInput;
    errors[key] ??= issue.message;
  }
  return { ok: false, errors };
}

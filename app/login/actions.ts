"use server";

import { z } from "zod";
import { redirect } from "next/navigation";
import { requestMagicLink, startSession } from "@/lib/auth";
import { checkDemoLogin } from "@/lib/demo";

export type LoginState = { sent?: boolean; error?: string; email?: string };

function safeNext(next: unknown): string {
  return typeof next === "string" && next.startsWith("/") && !next.startsWith("//") ? next : "/learn";
}

export async function sendLoginLink(_prev: LoginState, form: FormData): Promise<LoginState> {
  const email = String(form.get("email") ?? "").trim();
  if (!z.email().safeParse(email).success) return { error: "Enter a valid email address.", email };
  await requestMagicLink(email, safeNext(form.get("next")));
  return { sent: true, email };
}

/** Demo/test accounts only: email + shared password, no email round trip. */
export async function demoLogin(_prev: LoginState, form: FormData): Promise<LoginState> {
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const password = String(form.get("password") ?? "");
  if (!checkDemoLogin(email, password)) return { error: "Email or password is wrong.", email };
  await startSession(email);
  redirect(safeNext(form.get("next")));
}

"use server";

import { after } from "next/server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { emailPasswordReset, emailSignInCode } from "@/lib/auth/account-emails";
import { safeNext } from "./safe-next";

export type AuthFormState = {
  error?: string;
  message?: string;
  fieldErrors?: Record<string, string[] | undefined>;
  /** Email-code login: which step the form is on. */
  step?: "email" | "code";
  email?: string;
};

const email = z.email("Enter a valid email address").transform((v) => v.trim().toLowerCase());
const password = z.string().min(8, "Use at least 8 characters").max(72, "Use at most 72 characters");

// ---------------------------------------------------------------------------
// Password sign-in
// ---------------------------------------------------------------------------
export async function signInWithPassword(_: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const parsed = z
    .object({ email, password: z.string().min(1, "Enter your password") })
    .safeParse({ email: formData.get("email"), password: formData.get("password") });
  if (!parsed.success) return { fieldErrors: z.flattenError(parsed.error).fieldErrors };

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) {
    if (error.code === "email_not_confirmed") {
      return { error: "Confirm your email first. We sent you a link when you signed up." };
    }
    return { error: "That email and password don't match." };
  }
  redirect(safeNext(formData.get("next")));
}

// ---------------------------------------------------------------------------
// Email code sign-in (existing accounts only)
// ---------------------------------------------------------------------------
export async function sendSignInCode(_: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const parsed = email.safeParse(formData.get("email"));
  if (!parsed.success) return { step: "email", fieldErrors: { email: ["Enter a valid email address"] } };

  // Sent after the response, so timing doesn't reveal whether an account exists.
  after(() => emailSignInCode(parsed.data));
  return {
    step: "code",
    email: parsed.data,
    message: "If that email has an account, we sent it a sign-in code.",
  };
}

export async function verifySignInCode(_: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const parsed = z
    .object({ email, token: z.string().regex(/^\d{6,10}$/, "Enter the code from the email") })
    .safeParse({ email: formData.get("email"), token: String(formData.get("token") ?? "").replace(/\s/g, "") });
  if (!parsed.success) {
    return { step: "code", email: String(formData.get("email") ?? ""), fieldErrors: z.flattenError(parsed.error).fieldErrors };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.verifyOtp({ email: parsed.data.email, token: parsed.data.token, type: "email" });
  if (error) {
    return { step: "code", email: parsed.data.email, error: "That code is wrong or has expired." };
  }
  redirect(safeNext(formData.get("next")));
}

// ---------------------------------------------------------------------------
// Password reset
// ---------------------------------------------------------------------------
export async function requestPasswordReset(_: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const parsed = email.safeParse(formData.get("email"));
  if (!parsed.success) return { fieldErrors: { email: ["Enter a valid email address"] } };

  after(() => emailPasswordReset(parsed.data));
  return { message: `If ${parsed.data} has an account, we sent it a link to reset the password.` };
}

export async function updatePassword(_: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const parsed = z
    .object({ password, confirm: z.string() })
    .refine((v) => v.password === v.confirm, { path: ["confirm"], message: "Passwords don't match" })
    .safeParse({ password: formData.get("password"), confirm: formData.get("confirm") });
  if (!parsed.success) return { fieldErrors: z.flattenError(parsed.error).fieldErrors };

  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims?.sub) redirect("/login?next=/account/reset-password");

  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) {
    if (error.code === "same_password") return { fieldErrors: { password: ["Choose a password you haven't used here"] } };
    if (error.code === "weak_password") return { fieldErrors: { password: [error.message] } };
    if (error.code === "reauthentication_needed") {
      return { error: "For security, sign in again before changing your password." };
    }
    return { error: "We couldn't update your password. Try again." };
  }
  redirect("/app?password=updated");
}

// ---------------------------------------------------------------------------
// Sign-out
// ---------------------------------------------------------------------------
export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}

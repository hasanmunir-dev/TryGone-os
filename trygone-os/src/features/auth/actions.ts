"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { publicEnv } from "@/lib/env";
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

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithOtp({
    email: parsed.data,
    options: { shouldCreateUser: false },
  });
  // Don't reveal whether an account exists. Rate limits are the exception:
  // the user needs to know to wait.
  if (error?.status === 429) {
    return { step: "email", email: parsed.data, error: "Too many requests. Wait a minute and try again." };
  }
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
// Sign-up
// ---------------------------------------------------------------------------
export async function signUp(_: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const parsed = z
    .object({
      fullName: z.string().trim().min(2, "Enter your name").max(120),
      email,
      password,
    })
    .safeParse({
      fullName: formData.get("fullName"),
      email: formData.get("email"),
      password: formData.get("password"),
    });
  if (!parsed.success) return { fieldErrors: z.flattenError(parsed.error).fieldErrors };

  const next = safeNext(formData.get("next"), "/onboarding");
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: {
      data: { full_name: parsed.data.fullName },
      emailRedirectTo: `${publicEnv.appUrl}/auth/confirm?next=${encodeURIComponent(next)}`,
    },
  });

  if (error) {
    if (error.code === "weak_password") return { fieldErrors: { password: [error.message] } };
    if (error.status === 429) return { error: "Too many sign-up attempts. Wait a minute and try again." };
    return { error: "We couldn't create your account. Try again in a moment." };
  }

  // Email confirmation off (local testing): already signed in.
  if (data.session) {
    redirect(next);
  }

  // Same message whether or not the address was already registered.
  return {
    message: `We sent a confirmation link to ${parsed.data.email}. Open it to finish creating your account.`,
    email: parsed.data.email,
  };
}

// ---------------------------------------------------------------------------
// Password reset
// ---------------------------------------------------------------------------
export async function requestPasswordReset(_: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const parsed = email.safeParse(formData.get("email"));
  if (!parsed.success) return { fieldErrors: { email: ["Enter a valid email address"] } };

  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(parsed.data, {
    redirectTo: `${publicEnv.appUrl}/auth/confirm?next=/account/reset-password`,
  });
  if (error?.status === 429) return { error: "Too many requests. Wait a minute and try again." };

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
  redirect("/?password=updated");
}

// ---------------------------------------------------------------------------
// Sign-out
// ---------------------------------------------------------------------------
export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}

"use server";

import { redirect } from "next/navigation";
import { createClient as createPlainClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { ActionResult } from "@/lib/action-result";
import { ActionError, runAction } from "@/lib/action";
import { getUserId } from "@/lib/auth/dal";
import { publicEnv } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";
import type { AuthFormState } from "@/features/auth/actions";

const password = z.string().min(8, "Use at least 8 characters").max(72, "Use at most 72 characters");

/** Change the password from the profile, proving the current one first. */
export async function changePassword(_: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const parsed = z
    .object({ current: z.string().min(1, "Enter your current password"), password, confirm: z.string() })
    .refine((v) => v.password === v.confirm, { path: ["confirm"], message: "Passwords don't match" })
    .refine((v) => v.password !== v.current, { path: ["password"], message: "Choose a different password" })
    .safeParse({
      current: formData.get("current"),
      password: formData.get("password"),
      confirm: formData.get("confirm"),
    });
  if (!parsed.success) return { fieldErrors: z.flattenError(parsed.error).fieldErrors };

  const user = await getUserId();
  if (!user) redirect("/login?next=/account/security");

  // Checked on a separate, throwaway session so the signed-in one is untouched.
  const checker = createPlainClient(publicEnv.supabaseUrl, publicEnv.supabasePublishableKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error: wrong } = await checker.auth.signInWithPassword({ email: user.email, password: parsed.data.current });
  if (wrong) {
    if (wrong.status === 429) return { error: "Too many attempts. Wait a few minutes and try again." };
    return { fieldErrors: { current: ["That isn't your current password"] } };
  }
  await checker.auth.signOut({ scope: "local" });

  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) {
    if (error.code === "weak_password") return { fieldErrors: { password: [error.message] } };
    if (error.code === "reauthentication_needed") {
      return { error: "For security, sign out, sign in again and then change your password." };
    }
    return { error: "We couldn't change your password. Try again." };
  }
  return { message: "Password changed." };
}

export async function signOutOtherDevices(): Promise<ActionResult> {
  return runAction(async () => {
    const supabase = await createClient();
    const { error } = await supabase.auth.signOut({ scope: "others" });
    if (error) throw new ActionError("Couldn't sign the other devices out. Try again.");
    return { ok: true, message: "Signed out everywhere else." };
  });
}

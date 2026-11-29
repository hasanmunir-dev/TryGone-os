import "server-only";
import { publicEnv } from "@/lib/env";
import { sendEmail } from "@/lib/resend/send-email";
import { createAdminClient } from "@/lib/supabase/admin";

// Password-reset, sign-in and confirmation emails are sent by the app through
// Resend, so they don't depend on Supabase's own SMTP settings. The links and
// codes come from Supabase Auth's admin API.

/** At most 4 account emails to one address in 10 minutes. */
export async function tooManyAccountEmails(email: string) {
  const since = new Date(Date.now() - 10 * 60_000).toISOString();
  const { count } = await createAdminClient()
    .from("email_logs")
    .select("id", { count: "exact", head: true })
    .eq("to_email", email)
    .eq("template", "ACCOUNT_ACCESS")
    .gte("created_at", since);
  return (count ?? 0) >= 4;
}

/** A link that signs the person in through /auth/confirm, then opens `next`. */
export function confirmLink(tokenHash: string, type: string, next: string) {
  const url = new URL("/auth/confirm", publicEnv.appUrl);
  url.searchParams.set("token_hash", tokenHash);
  url.searchParams.set("type", type);
  url.searchParams.set("next", next);
  return url.toString();
}

export async function sendAccountEmail(input: {
  email: string;
  subject: string;
  message: string;
  actionLabel?: string;
  actionUrl?: string;
}): Promise<boolean> {
  const result = await sendEmail("ACCOUNT_ACCESS", input.email, {
    subject: input.subject,
    heading: input.subject,
    message: input.message,
    action_label: input.actionLabel,
    action_url: input.actionUrl,
  });
  if (result.status !== "sent") console.error("[account email] not sent", result.status);
  return result.status === "sent";
}

/**
 * Only addresses with an account get mail. This matters: asking Supabase for a
 * magic link for an unknown address would create an account.
 */
async function hasAccount(email: string) {
  const { data } = await createAdminClient().from("profiles").select("id").eq("email", email).maybeSingle();
  return Boolean(data);
}

export async function emailPasswordReset(email: string): Promise<boolean> {
  if (!(await hasAccount(email)) || (await tooManyAccountEmails(email))) return false;
  const { data, error } = await createAdminClient().auth.admin.generateLink({ type: "recovery", email });
  if (error || !data.properties) {
    console.error("[password reset]", error?.code, error?.message);
    return false;
  }
  return sendAccountEmail({
    email,
    subject: "Reset your password",
    message: "Use this link to choose a new password. It works once. If you didn't ask for it, ignore this email.",
    actionLabel: "Choose a new password",
    actionUrl: confirmLink(data.properties.hashed_token, "recovery", "/account/reset-password"),
  });
}

export async function emailSignInCode(email: string): Promise<boolean> {
  if (!(await hasAccount(email)) || (await tooManyAccountEmails(email))) return false;
  const { data, error } = await createAdminClient().auth.admin.generateLink({ type: "magiclink", email });
  if (error || !data.properties) {
    console.error("[sign-in code]", error?.code, error?.message);
    return false;
  }
  return sendAccountEmail({
    email,
    subject: "Your sign-in code",
    message: `Your code is ${data.properties.email_otp}\n\nIt works once and expires soon. If you didn't ask for it, ignore this email.`,
  });
}

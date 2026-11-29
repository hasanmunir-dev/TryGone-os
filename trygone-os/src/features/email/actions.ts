"use server";

import { getCurrentUser, getUserId, PermissionError, requirePermission } from "@/lib/auth/dal";
import { sendQueuedEmailsSoon } from "@/lib/resend/dispatch";
import { publicEnv } from "@/lib/env";
import { sendEmail } from "@/lib/resend/send-email";

export type TestEmailResult = { ok: boolean; message: string };

/** After a browser-side write that queued email, such as a mention in a message. */
export async function flushEmails(): Promise<void> {
  if (await getUserId()) sendQueuedEmailsSoon();
}

/**
 * Privileged operation (uses the Resend secret) → Server Action. Re-checks
 * the session and permission server-side; the button being visible proves nothing.
 */
export async function sendTestEmail(orgSlug: string): Promise<TestEmailResult> {
  let org;
  try {
    org = await requirePermission(orgSlug, "email.view_logs");
  } catch (e) {
    if (e instanceof PermissionError) return { ok: false, message: "You don't have permission to send test emails." };
    throw e;
  }
  const user = await getCurrentUser();

  const result = await sendEmail(
    "SYSTEM_NOTICE",
    user.email,
    {
      subject: `Test email from ${org.name}`,
      heading: "Email delivery works",
      message: `This is a test email from TryGone OS for ${org.name}.\n\nIf you're reading it, Resend accepted and delivered the message. Its status in the email log updates as delivery events arrive.`,
      action_label: "Open email logs",
      action_url: `${publicEnv.appUrl}/o/${org.slug}/settings/email`,
    },
    { userId: user.id, organizationId: org.id },
  );

  if (result.status === "sent") return { ok: true, message: `Sent to ${user.email}. Check your inbox.` };
  if (result.status === "skipped") return { ok: false, message: `Not sent (${result.reason.replace("_", " ")}).` };
  return { ok: false, message: `Resend rejected the email: ${result.error}` };
}

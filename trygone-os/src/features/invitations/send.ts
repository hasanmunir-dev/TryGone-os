import "server-only";
import { publicEnv } from "@/lib/env";
import { sendEmail } from "@/lib/resend/send-email";

export const inviteUrl = (token: string) => `${publicEnv.appUrl}/invite/${token}`;

/**
 * Invitation emails carry a secret token, so they are sent directly (never
 * through the outbox, which stores variables). Returns null on success, or a
 * short reason the email didn't go out.
 */
export async function sendInvitationEmail(input: {
  email: string;
  token: string;
  organizationId: string;
  organizationName: string;
  inviterName: string;
  roleName: string;
  expiresAt: string;
  message?: string | null;
}): Promise<string | null> {
  const result = await sendEmail(
    "ORGANIZATION_INVITATION",
    input.email,
    {
      organization_name: input.organizationName,
      inviter_name: input.inviterName,
      role_name: input.roleName,
      invite_url: inviteUrl(input.token),
      expires_on: new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeZone: "UTC" }).format(
        new Date(input.expiresAt),
      ),
      message: input.message || null,
    },
    { organizationId: input.organizationId },
  );
  if (result.status === "sent") return null;
  if (result.status === "failed") return result.error;
  return result.reason === "suppressed"
    ? "This address is blocked after an earlier bounce or complaint."
    : "The email was not sent.";
}

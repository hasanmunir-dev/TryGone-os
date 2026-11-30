import "server-only";

function required(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing environment variable ${name}. See .env.example.`);
  }
  return value;
}

/** Server-only secrets. Read lazily so a missing optional key fails only where it is used. */
export const serverEnv = {
  get supabaseSecretKey() {
    return process.env.SUPABASE_SECRET_KEY ?? required("SUPABASE_SERVICE_ROLE_KEY");
  },
  get resendApiKey() {
    return required("RESEND_API_KEY");
  },
  get resendWebhookSecret() {
    return required("RESEND_WEBHOOK_SECRET");
  },
  get internalApiSecret() {
    return required("INTERNAL_API_SECRET");
  },
  /** Optional: a published Resend template for invitations (see resend-templates/). */
  get resendInvitationTemplateId() {
    return process.env.RESEND_INVITATION_TEMPLATE_ID?.trim() || undefined;
  },
  /** Optional: the Apps Script web app that stores certificates (docs/certificates.md). */
  get certificatesScriptUrl() {
    return process.env.CERTIFICATES_SCRIPT_URL?.trim() || undefined;
  },
  get certificatesScriptSecret() {
    return process.env.CERTIFICATES_SCRIPT_SECRET?.trim() || undefined;
  },
  get emailFromNotifications() {
    return process.env.EMAIL_FROM_NOTIFICATIONS ?? "TryGone <notifications@notify.trygone.com>";
  },
  get emailFromFinance() {
    return process.env.EMAIL_FROM_FINANCE ?? "TryGone Finance <finance@notify.trygone.com>";
  },
  get emailReplyTo() {
    return process.env.EMAIL_REPLY_TO ?? "info@trygone.com";
  },
};

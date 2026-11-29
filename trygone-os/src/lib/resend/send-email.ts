import "server-only";
import { render, toPlainText } from "react-email";
import { serverEnv } from "@/lib/env.server";
import { getResend } from "./client";
import { EMAIL_TEMPLATES, type EmailTemplateKey, type EmailVariables } from "./email-registry";
import { logEmail } from "./email-logger";
import { shouldSend, type SkipReason } from "./email-preferences";
import { addressOf, normalizeEmail } from "./email-validation";

export type SendEmailOptions = {
  /** Recipient's user id, when known: enables preference checks. */
  userId?: string | null;
  organizationId?: string | null;
  /** Outbox row this send belongs to (dispatcher only). */
  outboxId?: string | null;
  /** Passed to Resend as the Idempotency-Key header (safe retries). */
  idempotencyKey?: string;
  /** Skip the preference check (the outbox path already did it). */
  skipPreferenceCheck?: boolean;
};

export type SendEmailResult =
  | { status: "sent"; providerMessageId: string }
  | { status: "skipped"; reason: SkipReason | "invalid_address" }
  | { status: "failed"; error: string; retryable: boolean };

/**
 * The single way the app sends email: validate → preferences/suppression →
 * render (HTML + text, or a template hosted in Resend) → Resend → email_logs.
 * Never throws for provider errors; returns a result the caller can act on.
 */
export async function sendEmail<K extends EmailTemplateKey>(
  key: K,
  to: string,
  variables: EmailVariables<K>,
  opts: SendEmailOptions = {},
): Promise<SendEmailResult> {
  // Each entry is a different generic instance; widen once here.
  const template = EMAIL_TEMPLATES[key] as unknown as (typeof EMAIL_TEMPLATES)["SYSTEM_NOTICE"];

  const toEmail = normalizeEmail(to);
  if (!toEmail) return { status: "skipped", reason: "invalid_address" };

  const parsed = template.variables.safeParse(variables);
  if (!parsed.success) {
    return { status: "failed", error: `Invalid variables for ${key}: ${parsed.error.message}`, retryable: false };
  }
  const vars = parsed.data;

  if (!opts.skipPreferenceCheck) {
    const decision = await shouldSend({
      toEmail,
      userId: opts.userId,
      category: template.category,
      essential: template.essential,
    });
    if (!decision.send) return { status: "skipped", reason: decision.reason };
  }

  const from = template.from === "finance" ? serverEnv.emailFromFinance : serverEnv.emailFromNotifications;
  const subject = template.subject(vars);
  const hosted = template.hosted;
  const hostedId = hosted?.id();
  let body: { template: { id: string; variables: Record<string, string> } } | { html: string; text: string };
  if (hosted && hostedId) {
    body = { template: { id: hostedId, variables: hosted.variables(vars) } };
  } else {
    const html = await render(template.component(vars));
    body = { html, text: template.text?.(vars) ?? toPlainText(html) };
  }
  const replyTo = template.replyTo?.(vars) ?? serverEnv.emailReplyTo;

  const baseLog = {
    outbox_id: opts.outboxId ?? null,
    organization_id: opts.organizationId ?? null,
    template: key,
    category: template.category,
    to_email: toEmail,
    from_email: addressOf(from),
    subject,
    tags: { template: key },
  };

  try {
    const { data, error } = await getResend().emails.send(
      {
        from,
        to: [toEmail],
        subject,
        ...body,
        replyTo,
        tags: [
          { name: "template", value: key },
          { name: "category", value: template.category },
        ],
      },
      opts.idempotencyKey ? { idempotencyKey: opts.idempotencyKey } : undefined,
    );

    if (error || !data?.id) {
      const message = error?.message ?? "Resend returned no message id";
      // 4xx validation errors won't succeed on retry; rate limits and 5xx might.
      const retryable = !error || /rate|limit|timeout|internal|unavailable|application_error/i.test(`${error.name} ${message}`);
      await logEmail({ ...baseLog, status: "failed", failure_reason: message.slice(0, 500) });
      return { status: "failed", error: message, retryable };
    }

    await logEmail({ ...baseLog, status: "accepted", provider_message_id: data.id });
    return { status: "sent", providerMessageId: data.id };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await logEmail({ ...baseLog, status: "failed", failure_reason: message.slice(0, 500) });
    return { status: "failed", error: message, retryable: true };
  }
}

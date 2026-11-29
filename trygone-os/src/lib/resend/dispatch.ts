import "server-only";
import { after } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isEmailTemplateKey } from "./email-registry";
import { sendEmail } from "./send-email";

const BATCH_SIZE = 25;

/**
 * Send queued emails from the outbox. Rows are claimed with SKIP LOCKED, so
 * concurrent callers never send the same email twice.
 */
export async function dispatchOutbox() {
  const admin = createAdminClient();
  const { data: batch, error } = await admin.rpc("claim_email_outbox", { p_limit: BATCH_SIZE });
  if (error) throw new Error(`claim failed: ${error.message}`);

  const results = { claimed: batch?.length ?? 0, sent: 0, skipped: 0, retried: 0, failed: 0 };

  for (const row of batch ?? []) {
    let ok = false;
    let errorMessage: string | undefined;
    let permanent = false;

    if (!isEmailTemplateKey(row.template)) {
      errorMessage = `unknown template ${row.template}`;
      permanent = true;
    } else {
      const result = await sendEmail(row.template, row.to_email, row.variables as never, {
        userId: row.to_user_id,
        organizationId: row.organization_id,
        outboxId: row.id,
        idempotencyKey: `outbox:${row.id}`,
        // Preferences were checked when the row was enqueued; suppressions
        // may have been added since, and sendEmail still checks those.
        skipPreferenceCheck: false,
      });
      if (result.status === "sent") {
        ok = true;
        results.sent++;
      } else if (result.status === "skipped") {
        await admin
          .from("email_outbox")
          .update({ status: "suppressed", last_error: result.reason, locked_at: null })
          .eq("id", row.id);
        results.skipped++;
        continue;
      } else {
        errorMessage = result.error;
        permanent = !result.retryable;
      }
    }

    if (ok) {
      await admin.rpc("complete_email_outbox", { p_outbox_id: row.id, p_success: true });
      continue;
    }

    if (permanent) {
      // Not worth retrying: mark failed immediately.
      await admin
        .from("email_outbox")
        .update({ status: "failed", last_error: errorMessage?.slice(0, 500) ?? null, locked_at: null })
        .eq("id", row.id);
      results.failed++;
    } else {
      await admin.rpc("complete_email_outbox", {
        p_outbox_id: row.id,
        p_success: false,
        p_error: errorMessage?.slice(0, 500),
      });
      results.retried++;
    }
  }

  return results;
}

/**
 * Call from a Server Action that may have queued email: sends it after the
 * response. The database scheduler (pg_cron) does the same once deployed; this
 * makes notifications work without it, including on a local machine.
 */
export function sendQueuedEmailsSoon() {
  after(async () => {
    try {
      await dispatchOutbox();
    } catch (e) {
      console.error("[email] could not send queued email", e);
    }
  });
}

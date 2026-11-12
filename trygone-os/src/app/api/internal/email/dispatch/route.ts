import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { serverEnv } from "@/lib/env.server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isEmailTemplateKey } from "@/lib/resend/email-registry";
import { sendEmail } from "@/lib/resend/send-email";

// Called by pg_net right after an email is queued, and by pg_cron once a
// minute as a safety net (migration 1300). Authenticated with
// INTERNAL_API_SECRET, which equals the Vault secret `internal_api_secret`.

const BATCH_SIZE = 25;

function authorized(request: Request): boolean {
  const header = request.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  let expected: string;
  try {
    expected = serverEnv.internalApiSecret;
  } catch {
    return false; // not configured → refuse everything
  }
  const a = Buffer.from(token);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(request: Request) {
  if (!authorized(request)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const admin = createAdminClient();
  const { data: batch, error } = await admin.rpc("claim_email_outbox", { p_limit: BATCH_SIZE });
  if (error) {
    console.error("[email/dispatch] claim failed", error.message);
    return NextResponse.json({ error: "claim_failed" }, { status: 500 });
  }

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

  return NextResponse.json(results);
}

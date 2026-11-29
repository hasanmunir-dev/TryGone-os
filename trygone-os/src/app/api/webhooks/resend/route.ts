import { NextResponse } from "next/server";
import type { Json } from "@/types/database.types";
import { serverEnv } from "@/lib/env.server";
import { getResend } from "@/lib/resend/client";
import { EVENT_STATUS, shouldAdvance, suppressionReason } from "@/lib/resend/email-events";
import { createAdminClient } from "@/lib/supabase/admin";

// Resend delivery events (Svix-signed). Idempotent on the svix-id header.

type ResendEvent = {
  type: string;
  created_at?: string;
  data?: { email_id?: string; to?: string[] | string; [key: string]: unknown };
};

export async function POST(request: Request) {
  // Optional feature: without the signing secret, events can't be trusted.
  if (!process.env.RESEND_WEBHOOK_SECRET) {
    return NextResponse.json({ error: "webhook not configured" }, { status: 503 });
  }
  const payload = await request.text();
  const svixId = request.headers.get("svix-id");
  const svixTimestamp = request.headers.get("svix-timestamp");
  const svixSignature = request.headers.get("svix-signature");
  if (!svixId || !svixTimestamp || !svixSignature) {
    return NextResponse.json({ error: "missing signature headers" }, { status: 400 });
  }

  let event: ResendEvent;
  try {
    // Verifies the Svix signature and rejects timestamps outside the tolerance window.
    event = getResend().webhooks.verify({
      payload,
      headers: { id: svixId, timestamp: svixTimestamp, signature: svixSignature },
      webhookSecret: serverEnv.resendWebhookSecret,
    }) as unknown as ResendEvent;
  } catch {
    return NextResponse.json({ error: "invalid signature" }, { status: 400 });
  }

  const admin = createAdminClient();
  const messageId = event.data?.email_id ?? null;

  const { data: log } = messageId
    ? await admin.from("email_logs").select("id, status, to_email").eq("provider_message_id", messageId).maybeSingle()
    : { data: null };

  const { data: inserted, error: insertError } = await admin
    .from("email_events")
    .upsert(
      {
        provider_event_id: svixId,
        provider_message_id: messageId,
        email_log_id: log?.id ?? null,
        type: event.type,
        payload: JSON.parse(payload) as Json,
        occurred_at: event.created_at ?? null,
      },
      { onConflict: "provider_event_id", ignoreDuplicates: true },
    )
    .select("id");

  if (insertError) {
    console.error("[webhooks/resend] insert failed", insertError.message);
    return NextResponse.json({ error: "store_failed" }, { status: 500 }); // Resend retries
  }
  if (!inserted || inserted.length === 0) {
    return NextResponse.json({ ok: true, duplicate: true });
  }

  const nextStatus = EVENT_STATUS[event.type];
  if (log && nextStatus && shouldAdvance(log.status, nextStatus)) {
    const bounce = (event.data as { bounce?: { message?: string } } | undefined)?.bounce;
    await admin
      .from("email_logs")
      .update({
        status: nextStatus,
        status_updated_at: new Date().toISOString(),
        failure_reason: bounce?.message?.slice(0, 500) ?? undefined,
      })
      .eq("id", log.id);
  }

  const reason = suppressionReason(event.type, event);
  const to = log?.to_email ?? (Array.isArray(event.data?.to) ? event.data?.to[0] : event.data?.to);
  if (reason && to) {
    await admin
      .from("email_suppressions")
      .upsert({ email: to.toLowerCase(), reason, source: event.type }, { onConflict: "email", ignoreDuplicates: true });
  }

  return NextResponse.json({ ok: true });
}

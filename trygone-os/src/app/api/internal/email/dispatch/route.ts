import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { serverEnv } from "@/lib/env.server";
import { dispatchOutbox } from "@/lib/resend/dispatch";

// Called by pg_net right after an email is queued, and by pg_cron once a
// minute as a safety net (migration 1300). Authenticated with
// INTERNAL_API_SECRET, which equals the Vault secret `internal_api_secret`.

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
  try {
    return NextResponse.json(await dispatchOutbox());
  } catch (e) {
    console.error("[email/dispatch]", e);
    return NextResponse.json({ error: "claim_failed" }, { status: 500 });
  }
}

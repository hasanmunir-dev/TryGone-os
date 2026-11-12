import "server-only";
import type { Database } from "@/types/database.types";

export type EmailStatus = Database["public"]["Enums"]["email_status"];

/** Resend event type → email_logs.status. Unlisted events (opened, clicked…) are stored but don't change status. */
export const EVENT_STATUS: Record<string, EmailStatus> = {
  "email.sent": "sent",
  "email.delivered": "delivered",
  "email.delivery_delayed": "delivery_delayed",
  "email.bounced": "bounced",
  "email.complained": "complained",
  "email.failed": "failed",
};

// Status only moves forward. Terminal states are never overwritten.
const RANK: Record<EmailStatus, number> = {
  accepted: 0,
  delivery_delayed: 1,
  sent: 2,
  delivered: 3,
  bounced: 4,
  complained: 4,
  failed: 4,
};

export function shouldAdvance(current: EmailStatus, next: EmailStatus): boolean {
  if (RANK[current] >= 4) return false;
  return RANK[next] > RANK[current];
}

/** Hard bounces and complaints suppress future optional mail to the address. */
export function suppressionReason(type: string, payload: unknown): "bounced" | "complained" | null {
  if (type === "email.complained") return "complained";
  if (type === "email.bounced") {
    const bounceType = (payload as { data?: { bounce?: { type?: string } } })?.data?.bounce?.type;
    // Resend reports "Permanent" / "Transient"; treat unknown as permanent.
    return bounceType && /transient|temporary/i.test(bounceType) ? null : "bounced";
  }
  return null;
}

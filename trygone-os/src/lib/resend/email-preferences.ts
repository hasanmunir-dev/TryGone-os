import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import type { EmailCategory } from "./email-registry";

export type SkipReason = "suppressed" | "paused" | "category_off";

/**
 * Mirrors private.enqueue_email(): suppressed addresses get nothing; optional
 * mail also respects the recipient's pause switch and per-category setting.
 * Used for direct sends (the outbox path already checked when enqueuing).
 */
export async function shouldSend(opts: {
  toEmail: string;
  userId?: string | null;
  category: EmailCategory;
  essential: boolean;
}): Promise<{ send: true } | { send: false; reason: SkipReason }> {
  const admin = createAdminClient();

  const { data: suppressed } = await admin
    .from("email_suppressions")
    .select("email")
    .eq("email", opts.toEmail)
    .maybeSingle();
  if (suppressed) return { send: false, reason: "suppressed" };

  if (opts.essential || !opts.userId) return { send: true };

  const [settings, preference] = await Promise.all([
    admin.from("notification_settings").select("emails_paused").eq("user_id", opts.userId).maybeSingle(),
    admin
      .from("notification_preferences")
      .select("email")
      .eq("user_id", opts.userId)
      .eq("category", opts.category)
      .maybeSingle(),
  ]);
  if (settings.data?.emails_paused) return { send: false, reason: "paused" };
  if (preference.data && !preference.data.email) return { send: false, reason: "category_off" };
  return { send: true };
}

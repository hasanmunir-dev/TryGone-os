import "server-only";
import type { Database } from "@/types/database.types";
import { createAdminClient } from "@/lib/supabase/admin";

type EmailLogInsert = Database["public"]["Tables"]["email_logs"]["Insert"];

/** One row per provider send attempt. Never stores template variables. */
export async function logEmail(row: EmailLogInsert): Promise<void> {
  const admin = createAdminClient();
  const { error } = await admin.from("email_logs").insert(row);
  if (error) {
    // Logging must never break sending; surface it in server logs instead.
    console.error("[email] failed to write email_logs", { template: row.template, error: error.message });
  }
}

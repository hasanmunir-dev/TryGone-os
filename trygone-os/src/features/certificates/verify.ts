import "server-only";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { CODE_PATTERN, normalizeCode } from "./fields";

const verification = z.object({
  verification_code: z.string(),
  recipient_name: z.string(),
  title: z.string(),
  program_title: z.string().nullable(),
  organization_name: z.string(),
  completion_date: z.string().nullable(),
  issued_at: z.string(),
  status: z.enum(["valid", "revoked", "expired"]),
  file_id: z.string().nullable(),
});

export type Verification = z.infer<typeof verification>;

/** Public lookup by certificate ID. null when there is no such certificate. */
export async function verifyCertificate(input: string): Promise<Verification | null> {
  const code = normalizeCode(input);
  if (!CODE_PATTERN.test(code)) return null;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("verify_certificate", { p_code: code });
  if (error) throw new Error(error.message);
  return data ? verification.parse(data) : null;
}

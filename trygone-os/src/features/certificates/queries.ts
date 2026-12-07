import "server-only";
import { createClient } from "@/lib/supabase/server";
import { documentTypeOr, type DocumentType } from "./sections";

// Read with the signed-in user's client: RLS shows people their own
// certificates and letters, colleagues' published certificates, and everything
// to those who issue them.

export type CertificateRow = {
  id: string;
  /** Empty for a letter to someone without an account. */
  userId: string | null;
  type: DocumentType;
  recipientName: string;
  title: string;
  program: string;
  code: string;
  issuedAt: string;
  /** Set once the image is in Drive. */
  driveUrl: string | null;
  revokedAt: string | null;
  revokedReason: string | null;
};

export const CERTIFICATE_LIMIT = 500;

export async function getCertificates(
  orgId: string,
  options: { types: DocumentType[]; userId?: string; publishedOnly?: boolean },
): Promise<CertificateRow[]> {
  const supabase = await createClient();
  let query = supabase
    .from("certificates")
    .select("id, user_id, document_type, recipient_name, title, metadata, verification_code, issued_at, drive_url, revoked_at, revoked_reason")
    .eq("organization_id", orgId)
    .in("document_type", options.types)
    .order("issued_at", { ascending: false })
    .limit(CERTIFICATE_LIMIT);
  if (options.userId) query = query.eq("user_id", options.userId);
  if (options.publishedOnly) query = query.not("drive_url", "is", null).is("revoked_at", null);
  const { data, error } = await query;
  if (error) throw new Error(error.message);

  return (data ?? []).map((c) => {
    const metadata = (c.metadata ?? {}) as Record<string, unknown>;
    return {
      id: c.id,
      userId: c.user_id,
      type: documentTypeOr(c.document_type),
      recipientName: c.recipient_name,
      title: c.title,
      program: typeof metadata.programName === "string" ? metadata.programName : "",
      code: c.verification_code,
      issuedAt: c.issued_at,
      driveUrl: c.drive_url,
      revokedAt: c.revoked_at,
      revokedReason: c.revoked_reason,
    };
  });
}

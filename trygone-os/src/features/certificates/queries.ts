import "server-only";
import { fetchPage, likeTerm, type Paged } from "@/lib/list-params";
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
  /** Where a letter to someone without an account will find them. */
  recipientEmail: string | null;
  title: string;
  program: string;
  code: string;
  issuedAt: string;
  /** Set once the image is in Drive. */
  driveUrl: string | null;
  revokedAt: string | null;
  revokedReason: string | null;
};

export type CertificateState = "published" | "revoked" | "unfinished";

/** One page of certificates or letters, newest first. */
export async function getCertificates(
  orgId: string,
  options: {
    types: DocumentType[];
    userId?: string;
    publishedOnly?: boolean;
    state?: CertificateState;
    search?: string;
    page: number;
    pageSize?: number;
  },
): Promise<Paged<CertificateRow>> {
  const supabase = await createClient();
  const term = likeTerm(options.search ?? "");
  const result = await fetchPage(
    (from, to) => {
      let query = supabase
        .from("certificates")
        .select(
          "id, user_id, document_type, recipient_name, recipient_email, title, metadata, verification_code, issued_at, drive_url, revoked_at, revoked_reason",
          { count: "exact" },
        )
        .eq("organization_id", orgId)
        .in("document_type", options.types)
        .order("issued_at", { ascending: false })
        .order("id");
      if (options.userId) query = query.eq("user_id", options.userId);
      if (options.publishedOnly || options.state === "published") {
        query = query.not("drive_url", "is", null).is("revoked_at", null);
      }
      if (options.state === "revoked") query = query.not("revoked_at", "is", null);
      if (options.state === "unfinished") query = query.is("drive_url", null).is("revoked_at", null);
      if (term) {
        query = query.or(
          ["recipient_name", "title", "verification_code", "metadata->>programName"]
            .map((column) => `${column}.ilike.%${term}%`)
            .join(","),
        );
      }
      return query.range(from, to);
    },
    options.page,
    options.pageSize,
  );

  return {
    ...result,
    rows: result.rows.map((c) => {
      const metadata = (c.metadata ?? {}) as Record<string, unknown>;
      return {
        id: c.id,
        userId: c.user_id,
        type: documentTypeOr(c.document_type),
        recipientName: c.recipient_name,
        recipientEmail: c.recipient_email,
        title: c.title,
        program: typeof metadata.programName === "string" ? metadata.programName : "",
        code: c.verification_code,
        issuedAt: c.issued_at,
        driveUrl: c.drive_url,
        revokedAt: c.revoked_at,
        revokedReason: c.revoked_reason,
      };
    }),
  };
}

import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getUserId, PermissionError, requirePermission } from "@/lib/auth/dal";
import { sendQueuedEmailsSoon } from "@/lib/resend/dispatch";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { driveConfigured, trashInDrive, uploadToDrive } from "@/features/certificates/drive";
import { certificateFileName } from "@/features/certificates/fields";
import { isExportSize, MAX_PNG_BYTES, pageSizeOr } from "@/features/certificates/template-model";

// Receives the PNG the issuer's browser drew, saves it to Drive and publishes
// the certificate. A route handler because the image is too big for a Server Action.

export const maxDuration = 60;

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const refuse = (status: number, error: string) => NextResponse.json({ ok: false, error }, { status });

export async function POST(request: NextRequest) {
  // The session cookie authorizes this, so only our own pages may call it.
  const origin = request.headers.get("origin");
  if (!origin || new URL(origin).host !== request.headers.get("host")) return refuse(403, "Not allowed.");
  if (!(await getUserId())) return refuse(401, "Sign in again.");

  const query = z
    .object({ org: z.string().min(1).max(60), id: z.uuid() })
    .safeParse(Object.fromEntries(request.nextUrl.searchParams));
  if (!query.success) return refuse(400, "Missing certificate.");

  let org;
  try {
    org = await requirePermission(query.data.org, "certificates.issue");
  } catch (e) {
    if (e instanceof PermissionError) return refuse(403, "You don't have permission to do that.");
    throw e;
  }
  if (!driveConfigured()) return refuse(503, "Google Drive isn't set up yet.");

  const png = Buffer.from(await request.arrayBuffer());
  if (png.length > MAX_PNG_BYTES) return refuse(413, "The image is too large.");
  if (png.length < 24 || !png.subarray(0, 8).equals(PNG_SIGNATURE)) return refuse(400, "That isn't a certificate image.");

  const supabase = await createClient();
  const { data: certificate, error } = await supabase
    .from("certificates")
    .select("id, user_id, template_id, recipient_name, verification_code, drive_file_id, revoked_at")
    .eq("id", query.data.id)
    .eq("organization_id", org.id)
    .maybeSingle();
  if (error) return refuse(500, "Couldn't read the certificate.");
  if (!certificate || certificate.drive_file_id || certificate.revoked_at) {
    return refuse(409, "This certificate already has a file, or no longer exists.");
  }
  const { data: template } = await supabase
    .from("certificate_templates")
    .select("page_size")
    .eq("id", certificate.template_id ?? "")
    .eq("organization_id", org.id)
    .maybeSingle();
  if (!template || !isExportSize(pageSizeOr(template.page_size), png.readUInt32BE(16), png.readUInt32BE(20))) {
    return refuse(400, "The image doesn't match the template's page size.");
  }
  const { data: member } = await supabase
    .from("organization_memberships")
    .select("member_number")
    .eq("organization_id", org.id)
    .eq("user_id", certificate.user_id)
    .maybeSingle();

  let file;
  try {
    file = await uploadToDrive(
      certificateFileName(certificate.recipient_name, member?.member_number ?? null, certificate.verification_code),
      `${org.name} (${org.slug})`,
      png,
    );
  } catch (e) {
    console.error("[certificates] upload failed", e);
    return refuse(502, e instanceof Error ? e.message : "Couldn't save to Google Drive.");
  }

  const { error: attachError } = await createAdminClient().rpc("attach_certificate_file", {
    p_certificate_id: certificate.id,
    p_file_id: file.fileId,
    p_url: file.url,
  });
  if (attachError) {
    console.error("[certificates] couldn't record the file", attachError.message);
    await trashInDrive(file.fileId).catch(() => {});
    return refuse(500, "Couldn't publish the certificate.");
  }
  sendQueuedEmailsSoon();
  return NextResponse.json({ ok: true, url: file.url });
}

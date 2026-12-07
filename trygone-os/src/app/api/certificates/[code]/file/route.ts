import { NextResponse, type NextRequest } from "next/server";
import { downloadFromDrive, driveConfigured } from "@/features/certificates/drive";
import { CODE_PATTERN, certificateFileName, normalizeCode } from "@/features/certificates/fields";
import { getUserId } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";

// A certificate's PNG or a letter's PDF for people signed in to the OS. Row
// policies decide which ones: your own, published certificates of colleagues,
// and everything for those who issue them.
// Revoked ones aren't served. Visitors to an organization's website get the file
// through the API instead (/api/v1/certificates/{id}/file).
// ?download=1 saves it instead of showing it.

export const maxDuration = 60;

const refuse = (status: number, error: string) => NextResponse.json({ error }, { status });

export async function GET(request: NextRequest, context: RouteContext<"/api/certificates/[code]/file">) {
  if (!(await getUserId())) return refuse(401, "Sign in again.");
  const { code: raw } = await context.params;
  const code = normalizeCode(decodeURIComponent(raw));
  if (!CODE_PATTERN.test(code)) return refuse(404, "No certificate file.");

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("certificates")
    .select("document_type, recipient_name, verification_code, drive_file_id, revoked_at, expires_at")
    .eq("verification_code", code)
    .maybeSingle();
  if (error) return refuse(500, "Couldn't read the certificate.");
  const expired = data?.expires_at ? new Date(data.expires_at) < new Date() : false;
  if (!data?.drive_file_id || data.revoked_at || expired || !driveConfigured()) return refuse(404, "No certificate file.");

  let file: Buffer<ArrayBuffer>;
  try {
    file = await downloadFromDrive(data.drive_file_id);
  } catch (e) {
    console.error("[certificates] download failed", e);
    return refuse(502, "Couldn't read the file from Google Drive.");
  }

  const letter = data.document_type !== "certificate";
  const name = `${certificateFileName(data.recipient_name, null, data.verification_code)}.${letter ? "pdf" : "png"}`;
  const ascii = name.replace(/[^\x20-\x7e]+/g, "_");
  const disposition = request.nextUrl.searchParams.has("download") ? "attachment" : "inline";
  return new NextResponse(file, {
    headers: {
      "Content-Type": letter ? "application/pdf" : "image/png",
      "Content-Disposition": `${disposition}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`,
      "Cache-Control": "private, max-age=300",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

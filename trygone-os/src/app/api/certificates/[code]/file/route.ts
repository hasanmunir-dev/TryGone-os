import { NextResponse, type NextRequest } from "next/server";
import { downloadFromDrive, driveConfigured } from "@/features/certificates/drive";
import { certificateFileName } from "@/features/certificates/fields";
import { verifyCertificate } from "@/features/certificates/verify";

// The certificate PNG, for anyone who has its ID. Revoked ones aren't served.
// ?download=1 saves it instead of showing it.

export const maxDuration = 60;

export async function GET(request: NextRequest, context: RouteContext<"/api/certificates/[code]/file">) {
  const { code } = await context.params;
  const certificate = await verifyCertificate(code);
  if (!certificate?.file_id || !driveConfigured()) {
    return NextResponse.json({ error: "No certificate file." }, { status: 404 });
  }

  let png: Buffer<ArrayBuffer>;
  try {
    png = await downloadFromDrive(certificate.file_id);
  } catch (e) {
    console.error("[certificates] download failed", e);
    return NextResponse.json({ error: "Couldn't read the file from Google Drive." }, { status: 502 });
  }

  const name = `${certificateFileName(certificate.recipient_name, null, certificate.verification_code)}.png`;
  const ascii = name.replace(/[^\x20-\x7e]+/g, "_");
  const disposition = request.nextUrl.searchParams.has("download") ? "attachment" : "inline";
  return new NextResponse(png, {
    headers: {
      "Content-Type": "image/png",
      "Content-Disposition": `${disposition}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`,
      // Short, so a revocation takes effect quickly.
      "Cache-Control": "private, max-age=300",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

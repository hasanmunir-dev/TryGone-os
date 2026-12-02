import { NextResponse, type NextRequest } from "next/server";
import { downloadFromDrive } from "@/features/certificates/drive";
import { certificateFileName } from "@/features/certificates/fields";
import { ApiError, clientId, decodeParam, fromDatabase, handle, preflight } from "@/features/public-api/http";
import { driveConfigured } from "@/lib/drive-script";
import { createAdminClient } from "@/lib/supabase/admin";

// GET /api/v1/certificates/{certificate ID}/file
//
// The certificate's PNG, read from Google Drive. Only certificates of the key's
// organization, and only while they are valid. ?download=1 saves instead of shows.
// A publishable key may be sent as ?key= so the address works in an <img> tag.

export const maxDuration = 60;
export const OPTIONS = preflight;

export function GET(request: NextRequest, ctx: RouteContext<"/api/v1/certificates/[code]/file">) {
  return handle(
    request,
    "read",
    async (key) => {
      const { code } = await ctx.params;
      const { data, error } = await createAdminClient().rpc("api_certificate", {
        p_hash: key.hash,
        p_code: decodeParam(code),
        p_client: clientId(request),
      });
      if (error) throw fromDatabase(error);
      const certificate = data as unknown as { code: string; recipient_name: string; file_id: string | null } | null;
      if (!certificate?.file_id) throw new ApiError(404, "not_found", "No certificate file.");
      if (!driveConfigured()) throw new ApiError(503, "unavailable", "Certificate files are not available right now.");

      let png: Buffer<ArrayBuffer>;
      try {
        png = await downloadFromDrive(certificate.file_id);
      } catch (e) {
        console.error("[api/v1] certificate download failed", e);
        throw new ApiError(502, "unavailable", "The certificate couldn't be read from storage right now.");
      }

      const name = `${certificateFileName(certificate.recipient_name, null, certificate.code)}.png`;
      const ascii = name.replace(/[^\x20-\x7e]+/g, "_");
      const disposition = request.nextUrl.searchParams.has("download") ? "attachment" : "inline";
      return new NextResponse(png, {
        headers: {
          "Content-Type": "image/png",
          "Content-Disposition": `${disposition}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`,
          // Short, so a revocation takes effect quickly.
          "Cache-Control": "private, max-age=300",
          "X-Content-Type-Options": "nosniff",
          ...(request.headers.get("origin") && key.kind === "publishable" ? { "Access-Control-Allow-Origin": request.headers.get("origin")!, Vary: "Origin" } : {}),
        },
      });
    },
    { allowQueryKey: true },
  );
}

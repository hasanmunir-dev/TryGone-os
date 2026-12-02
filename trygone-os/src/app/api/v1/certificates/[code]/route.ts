import type { NextRequest } from "next/server";
import { ApiError, clientId, decodeParam, fromDatabase, handle, preflight } from "@/features/public-api/http";
import { createAdminClient } from "@/lib/supabase/admin";

// GET /api/v1/certificates/{certificate ID}
//
// Verifies a certificate issued by the organization that owns the API key.
// A certificate of another organization is "not found". Revoked and expired
// ones are reported as such. Publishable keys are enough.

export const OPTIONS = preflight;

export function GET(request: NextRequest, ctx: RouteContext<"/api/v1/certificates/[code]">) {
  return handle(request, "read", async (key) => {
    const { code } = await ctx.params;
    const { data, error } = await createAdminClient().rpc("api_certificate", {
      p_hash: key.hash,
      p_code: decodeParam(code),
      p_client: clientId(request),
    });
    if (error) throw fromDatabase(error);
    if (!data) throw new ApiError(404, "not_found", "No certificate has that ID.");

    // Links to the PNG in Google Drive, only while the certificate is valid. The files
    // are shared as "anyone with the link can view", so a website can load png_url
    // directly. file_url is the same image served through this API.
    const certificate = { ...(data as unknown as Record<string, unknown>) };
    const fileId = typeof certificate.file_id === "string" ? certificate.file_id : null;
    delete certificate.file_id;
    return {
      body: {
        data: {
          ...certificate,
          // lh3 serves the image inline to an <img>; drive.google.com/uc?export=view answers a browser's image request with 403.
          png_url: fileId ? `https://lh3.googleusercontent.com/d/${fileId}` : null,
          download_url: fileId ? `https://drive.google.com/uc?export=download&id=${fileId}` : null,
          drive_url: fileId ? `https://drive.google.com/file/d/${fileId}/view` : null,
          file_url: fileId ? `${request.nextUrl.origin}/api/v1/certificates/${certificate.code}/file` : null,
        },
      },
    };
  });
}

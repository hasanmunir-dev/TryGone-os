import { NextResponse, type NextRequest } from "next/server";
import { readResume } from "@/features/opportunities/resumes";
import { ApiError, fromDatabase, handle, preflight } from "@/features/public-api/http";
import { createAdminClient } from "@/lib/supabase/admin";

// GET /api/v1/applications/{id}/resume: the applicant's CV, as a download.
// Secret keys only. The file stays private in Drive; this is the way to it.

export const maxDuration = 60;
export const OPTIONS = preflight;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function GET(request: NextRequest, ctx: RouteContext<"/api/v1/applications/[id]/resume">) {
  return handle(request, "applications", async (key) => {
    const { id } = await ctx.params;
    if (!UUID.test(id)) throw new ApiError(404, "not_found", "Application not found.");
    const { data, error } = await createAdminClient().rpc("api_application", { p_hash: key.hash, p_id: id });
    if (error) throw fromDatabase(error);
    const fileId = (data as unknown as { resume_file_id?: string }).resume_file_id;
    if (!fileId) throw new ApiError(404, "not_found", "This application has no CV.");

    let file;
    try {
      file = await readResume(fileId);
    } catch (e) {
      console.error("[api/v1] reading the CV failed", e);
      throw new ApiError(502, "unavailable", "The CV couldn't be read from storage right now.");
    }
    return new NextResponse(new Uint8Array(file.bytes), {
      headers: {
        "Content-Type": file.mimeType,
        "Content-Disposition": `attachment; filename="${file.name.replace(/[^\w.\- ]+/g, "_")}"`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  });
}

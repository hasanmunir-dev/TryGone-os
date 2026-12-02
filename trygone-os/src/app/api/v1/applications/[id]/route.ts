import type { NextRequest } from "next/server";
import { ApiError, fromDatabase, handle, preflight } from "@/features/public-api/http";
import { createAdminClient } from "@/lib/supabase/admin";

// GET /api/v1/applications/{id}. Secret keys only.

export const OPTIONS = preflight;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function GET(request: NextRequest, ctx: RouteContext<"/api/v1/applications/[id]">) {
  return handle(request, "applications", async (key) => {
    const { id } = await ctx.params;
    if (!UUID.test(id)) throw new ApiError(404, "not_found", "Application not found.");
    const { data, error } = await createAdminClient().rpc("api_application", { p_hash: key.hash, p_id: id });
    if (error) throw fromDatabase(error);
    // The Drive file id is internal; the CV is fetched through /resume.
    const { resume_file_id: _drop, ...application } = data as unknown as Record<string, unknown>;
    return { body: { data: { ...application, has_resume: Boolean(_drop) } } };
  });
}

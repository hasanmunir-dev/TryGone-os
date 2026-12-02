import type { NextRequest } from "next/server";
import { APPLICATION_STATUSES, isListingKind } from "@/features/opportunities/kinds";
import { ApiError, fromDatabase, handle, intParam, param, preflight } from "@/features/public-api/http";
import { createAdminClient } from "@/lib/supabase/admin";

// GET /api/v1/applications?listing=&kind=&status=&limit=&offset=
// Secret keys only: applications hold personal details. Server side use only.

export const OPTIONS = preflight;

export function GET(request: NextRequest) {
  return handle(request, "applications", async (key) => {
    const kind = param(request, "kind");
    if (kind && !isListingKind(kind)) throw new ApiError(422, "invalid", "Unknown kind.");
    const status = param(request, "status");
    if (status && !(APPLICATION_STATUSES as readonly string[]).includes(status)) {
      throw new ApiError(422, "invalid", `status must be one of ${APPLICATION_STATUSES.join(", ")}.`);
    }
    const { data, error } = await createAdminClient().rpc("api_applications", {
      p_hash: key.hash,
      p_listing: param(request, "listing"),
      p_kind: kind,
      p_status: status,
      p_limit: intParam(request, "limit", 50, 100),
      p_offset: intParam(request, "offset", 0, 100_000),
    });
    if (error) throw fromDatabase(error);
    return { body: data };
  });
}

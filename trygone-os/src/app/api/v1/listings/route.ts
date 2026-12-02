import type { NextRequest } from "next/server";
import { isListingKind } from "@/features/opportunities/kinds";
import { ApiError, fromDatabase, handle, intParam, param, preflight } from "@/features/public-api/http";
import { withForm } from "@/features/public-api/listings";
import { createAdminClient } from "@/lib/supabase/admin";

// GET /api/v1/listings?kind=&availability=&department=&phase=&limit=&offset=
// The published listings of the organization that owns the API key.

export const OPTIONS = preflight;

export function GET(request: NextRequest) {
  return handle(request, "read", async (key) => {
    const kind = param(request, "kind");
    if (kind && !isListingKind(kind)) {
      throw new ApiError(422, "invalid", "kind must be career, internship, opportunity, program or workshop.");
    }
    const availability = param(request, "availability");
    if (availability && !["open", "opening_soon", "closed"].includes(availability)) {
      throw new ApiError(422, "invalid", "availability must be open, opening_soon or closed.");
    }
    const phase = param(request, "phase");
    if (phase && !["upcoming", "past"].includes(phase)) {
      throw new ApiError(422, "invalid", "phase must be upcoming or past.");
    }

    const { data, error } = await createAdminClient().rpc("api_listings", {
      p_hash: key.hash,
      p_kind: kind,
      p_availability: availability,
      p_department: param(request, "department"),
      p_phase: phase,
      p_limit: intParam(request, "limit", 50, 100),
      p_offset: intParam(request, "offset", 0, 100_000),
    });
    if (error) throw fromDatabase(error);
    const result = data as unknown as { total: number; data: unknown[] };
    return { body: { data: result.data.map(withForm), total: result.total } };
  });
}

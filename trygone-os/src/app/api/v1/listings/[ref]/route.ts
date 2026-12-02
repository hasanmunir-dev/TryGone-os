import type { NextRequest } from "next/server";
import { fromDatabase, handle, preflight } from "@/features/public-api/http";
import { withForm } from "@/features/public-api/listings";
import { createAdminClient } from "@/lib/supabase/admin";

// GET /api/v1/listings/{slug or id}

export const OPTIONS = preflight;

export function GET(request: NextRequest, ctx: RouteContext<"/api/v1/listings/[ref]">) {
  return handle(request, "read", async (key) => {
    const { ref } = await ctx.params;
    const { data, error } = await createAdminClient().rpc("api_listing", { p_hash: key.hash, p_ref: ref });
    if (error) throw fromDatabase(error);
    return { body: { data: withForm(data) } };
  });
}

import "server-only";
import { cache } from "react";
import { getInternalOrganization } from "@/lib/auth/dal";
import { fetchPage, likeTerm } from "@/lib/list-params";
import { can } from "@/lib/permissions/keys";
import { createClient } from "@/lib/supabase/server";
import type { Database } from "@/types/database.types";

// Reads use the signed-in user's session: row policies decide what they see.

export type ListingRow = Database["public"]["Tables"]["listings"]["Row"];
export type ApplicationRow = Database["public"]["Tables"]["listing_applications"]["Row"];
export type ApiKeyRow = Pick<
  Database["public"]["Tables"]["api_keys"]["Row"],
  "id" | "name" | "kind" | "prefix" | "allowed_origins" | "created_at" | "last_used_at" | "revoked_at"
>;

function must<T>(result: { data: T; error: { message: string } | null }): T {
  if (result.error) throw new Error(result.error.message);
  return result.data;
}

/** The organization and what the person may do here. */
export const getOpportunitiesContext = cache(async (orgSlug: string) => {
  const org = await getInternalOrganization(orgSlug);
  return {
    org,
    canManage: can(org, "opportunities.manage"),
    canReview: can(org, "opportunities.applications"),
    canKeys: can(org, "api_keys.manage"),
  };
});

/** Every listing, for the listing picker. */
export async function getListings(orgId: string) {
  const supabase = await createClient();
  return (
    must(await supabase.from("listings").select("id, title, kind").eq("organization_id", orgId).order("created_at", { ascending: false })) ?? []
  );
}

/** One page of listings, newest first. */
export async function getListingPage(
  orgId: string,
  filters: { kind?: string; status?: string; search?: string },
  page: number,
) {
  const supabase = await createClient();
  const term = likeTerm(filters.search ?? "");
  return fetchPage((from, to) => {
    let query = supabase
      .from("listings")
      .select("*", { count: "exact" })
      .eq("organization_id", orgId)
      .order("created_at", { ascending: false })
      .order("id");
    if (filters.kind) query = query.eq("kind", filters.kind);
    if (filters.status) query = query.eq("status", filters.status);
    if (term) query = query.or(`title.ilike.%${term}%,department.ilike.%${term}%,slug.ilike.%${term}%`);
    return query.range(from, to);
  }, page);
}

export async function getListing(orgId: string, id: string) {
  const supabase = await createClient();
  return must(await supabase.from("listings").select("*").eq("organization_id", orgId).eq("id", id).maybeSingle());
}

/** How many applications each listing has, by status. */
export async function getApplicationCounts(orgId: string) {
  const supabase = await createClient();
  const rows =
    must(await supabase.from("listing_applications").select("listing_id, status").eq("organization_id", orgId).limit(20000)) ?? [];
  const counts = new Map<string, { total: number; new: number }>();
  for (const r of rows) {
    const c = counts.get(r.listing_id) ?? { total: 0, new: 0 };
    c.total += 1;
    if (r.status === "new") c.new += 1;
    counts.set(r.listing_id, c);
  }
  return counts;
}

export async function getApplications(
  orgId: string,
  filters: { listingId?: string; kind?: string; status?: string; search?: string },
  page: number,
) {
  const supabase = await createClient();
  let listings = supabase.from("listings").select("id, title, slug, kind").eq("organization_id", orgId);
  if (filters.kind) listings = listings.eq("kind", filters.kind);
  const listingRows = must(await listings) ?? [];
  const byId = new Map(listingRows.map((l) => [l.id, l]));

  const term = likeTerm(filters.search ?? "");
  const result = await fetchPage((from, to) => {
    let query = supabase
      .from("listing_applications")
      .select("*", { count: "exact" })
      .eq("organization_id", orgId)
      .order("created_at", { ascending: false })
      .order("id");
    if (filters.listingId) query = query.eq("listing_id", filters.listingId);
    if (filters.status) query = query.eq("status", filters.status);
    if (filters.kind) query = query.in("listing_id", listingRows.map((l) => l.id).concat("00000000-0000-0000-0000-000000000000"));
    if (term) query = query.or(`full_name.ilike.%${term}%,email.ilike.%${term}%`);
    return query.range(from, to);
  }, page);
  return { ...result, rows: result.rows.map((a) => ({ ...a, listing: byId.get(a.listing_id) ?? null })) };
}

export async function getApplication(orgId: string, id: string) {
  const supabase = await createClient();
  const application = must(
    await supabase.from("listing_applications").select("*").eq("organization_id", orgId).eq("id", id).maybeSingle(),
  );
  if (!application) return null;
  const listing = must(await supabase.from("listings").select("id, title, slug, kind").eq("id", application.listing_id).maybeSingle());
  return { ...application, listing };
}

export async function getApiKeys(orgId: string): Promise<ApiKeyRow[]> {
  const supabase = await createClient();
  return (
    must(
      await supabase
        .from("api_keys")
        .select("id, name, kind, prefix, allowed_origins, created_at, last_used_at, revoked_at")
        .eq("organization_id", orgId)
        .order("created_at", { ascending: false }),
    ) ?? []
  );
}

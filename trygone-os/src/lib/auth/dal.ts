import "server-only";
import { cache } from "react";
import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { can, type Permission } from "@/lib/permissions/keys";
import {
  cachedMemberships,
  cachedPermissionKeys,
  cachedProfile,
  queryMemberships,
  type MembershipRow,
} from "@/lib/data/loaders";

// Data access layer: every server-side "who is this and what may they do".
//
//  * Identity is verified on every request: getClaims() checks the JWT
//    signature locally (cached JWKS, ~2 ms, no network).
//  * Profile and memberships come from the server cache, keyed by that
//    verified user id (src/lib/data/loaders.ts), so rendering a page needs no
//    Supabase round trip on a cache hit.
//  * Rendering may use cached permissions (UI gating; RLS still re-checks
//    every query). Server Actions authorize against FRESH memberships via
//    requirePermission(), so a revoked permission stops working at once.
//  * React cache() deduplicates each function within one request.

export type CurrentUser = {
  id: string;
  email: string;
  fullName: string | null;
  displayName: string | null;
  avatarPath: string | null;
};

export type MyOrganization = {
  id: string;
  name: string;
  slug: string;
  logoPath: string | null;
  membershipId: string;
  roleKeys: string[];
  permissions: string[];
  isOwner: boolean;
};

/** Verified user id from the session cookie, or null. No database call. */
export const getUserId = cache(async (): Promise<{ id: string; email: string; fullName: string | null } | null> => {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (error || !claims?.sub) return null;
  const meta = (claims.user_metadata ?? {}) as Record<string, unknown>;
  return {
    id: claims.sub,
    email: (claims.email as string | undefined) ?? "",
    fullName: (meta.full_name as string | undefined) ?? null,
  };
});

/** The signed-in user, or null. Does not redirect. */
export const getOptionalUser = cache(async (): Promise<CurrentUser | null> => {
  const session = await getUserId();
  if (!session) return null;
  const profile = await cachedProfile(session.id);
  return {
    id: session.id,
    email: profile?.email ?? session.email,
    fullName: profile?.full_name ?? session.fullName,
    displayName: profile?.display_name ?? null,
    avatarPath: profile?.avatar_path ?? null,
  };
});

/** The signed-in user. Redirects to /login when signed out. */
export async function getCurrentUser(): Promise<CurrentUser> {
  const user = await getOptionalUser();
  if (!user) redirect("/login");
  return user;
}

async function toOrganizations(rows: MembershipRow[]): Promise<MyOrganization[]> {
  const allKeys = rows.some((r) => r.grantsAll) ? await cachedPermissionKeys() : [];
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    slug: r.slug,
    logoPath: r.logoPath,
    membershipId: r.membershipId,
    roleKeys: r.roleKeys,
    permissions: r.grantsAll ? allKeys : r.rolePermissions,
    isOwner: r.grantsAll,
  }));
}

/** Organizations the user is an active member of, with effective permissions (server-cached). */
export const getMyOrganizations = cache(async (): Promise<MyOrganization[]> => {
  const session = await getUserId();
  if (!session) return [];
  return toOrganizations(await cachedMemberships(session.id));
});

/** Same, read straight from the database. For authorization decisions in Server Actions. */
const getMyOrganizationsFresh = cache(async (): Promise<MyOrganization[]> => {
  const session = await getUserId();
  if (!session) return [];
  return toOrganizations(await queryMemberships(session.id));
});

/**
 * Resolve an org slug for the current user, or 404 (also for orgs they
 * don't belong to). If the cached list doesn't have it (just joined or just
 * created elsewhere), checks the database once before giving up.
 */
export const getOrganization = cache(async (slug: string): Promise<MyOrganization> => {
  await getCurrentUser();
  const cached = (await getMyOrganizations()).find((o) => o.slug === slug);
  if (cached) return cached;
  const fresh = (await getMyOrganizationsFresh()).find((o) => o.slug === slug);
  if (!fresh) notFound();
  return fresh;
});

export class PermissionError extends Error {
  constructor(public readonly permission: Permission | "membership") {
    super(`Missing permission: ${permission}`);
    this.name = "PermissionError";
  }
}

/**
 * Authorization for Server Actions and Route Handlers: always uses fresh
 * membership data. Throws PermissionError. Postgres still re-checks
 * everything; this makes the action fail fast with a clear message.
 */
export async function requirePermission(slug: string, permission: Permission | null): Promise<MyOrganization> {
  const user = await getUserId();
  if (!user) redirect("/login");
  const org = (await getMyOrganizationsFresh()).find((o) => o.slug === slug);
  if (!org) throw new PermissionError("membership");
  if (permission && !can(org, permission)) throw new PermissionError(permission);
  return org;
}

import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { tags } from "./tags";

// Server-cached loaders.
//
// SECURITY: these run with the service-role client (RLS is bypassed) and are
// keyed only by ids. They must ONLY be called after the data access layer
// has authorized the caller for that id: the user id comes from a verified
// JWT, and an organization id comes from the caller's own memberships.
// Import them from src/lib/auth/dal.ts and src/lib/data/organization.ts
// only, never from pages, components or actions.
//
// 'use cache: remote' is shared across server instances (Vercel provides the
// handler; locally it is in-memory). Freshness: entries are served for up
// to 30 s before revalidating in the background, and are dropped after
// 10 minutes. Writes invalidate the matching tags immediately.

const profileLife = { stale: 300, revalidate: 30, expire: 600 };

export type MembershipRow = {
  membershipId: string;
  id: string;
  name: string;
  slug: string;
  logoPath: string | null;
  roleKeys: string[];
  grantsAll: boolean;
  /** Only external (client) roles: sees the projects they were added to. */
  isExternal: boolean;
  rolePermissions: string[];
};

/** Uncached: one query for a user's active memberships with roles and permissions. */
export async function queryMemberships(userId: string): Promise<MembershipRow[]> {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("organization_memberships")
    .select(
      "id, organization:organizations!inner(id, name, slug, logo_path, deleted_at), membership_roles(role:roles(key, grants_all, is_external, role_permissions(permission_key)))",
    )
    .eq("user_id", userId)
    .eq("status", "active")
    .is("organization.deleted_at", null)
    .is("organization.suspended_at", null);
  if (error) throw new Error(`Could not load memberships: ${error.message}`);

  return (data ?? [])
    .map((m) => {
      const roles = (m.membership_roles ?? []).map((mr) => mr.role).filter((r) => r !== null);
      return {
        membershipId: m.id,
        id: m.organization.id,
        name: m.organization.name,
        slug: m.organization.slug,
        logoPath: m.organization.logo_path,
        roleKeys: roles.map((r) => r.key).sort(),
        grantsAll: roles.some((r) => r.grants_all),
        isExternal: !roles.some((r) => !r.is_external),
        rolePermissions: [...new Set(roles.flatMap((r) => r.role_permissions.map((p) => p.permission_key)))].sort(),
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

export async function cachedMemberships(userId: string): Promise<MembershipRow[]> {
  "use cache: remote";
  cacheTag(tags.userOrgs(userId));
  cacheLife(profileLife);
  const rows = await queryMemberships(userId);
  // Renaming an organization also refreshes every member's switcher.
  for (const row of rows) cacheTag(tags.org(row.id));
  return rows;
}

/** Uncached: is this user a super admin (platform admin)? Fails closed. */
export async function queryIsSuperAdmin(userId: string): Promise<boolean> {
  const { data, error } = await createAdminClient()
    .from("platform_admins")
    .select("user_id")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) console.error("[super admin] check failed", error.message);
  return Boolean(data);
}

/** For rendering only. Server Actions use queryIsSuperAdmin(). */
export async function cachedIsSuperAdmin(userId: string): Promise<boolean> {
  "use cache: remote";
  cacheTag(tags.platformAdmins);
  cacheLife({ stale: 300, revalidate: 60, expire: 3600 });
  return queryIsSuperAdmin(userId);
}

/** Uncached: an active organization by slug, for super admins who are not members. */
export async function queryActiveOrganization(slug: string) {
  const { data, error } = await createAdminClient()
    .from("organizations")
    .select("id, name, slug, logo_path")
    .eq("slug", slug)
    .is("deleted_at", null)
    .is("suspended_at", null)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data;
}

export async function cachedPermissionKeys(): Promise<string[]> {
  "use cache: remote";
  cacheTag(tags.permissions);
  cacheLife("days");
  const admin = createAdminClient();
  const { data, error } = await admin.from("permissions").select("key").order("key");
  if (error) throw new Error(error.message);
  return (data ?? []).map((p) => p.key);
}

export async function cachedPermissionCatalog() {
  "use cache: remote";
  cacheTag(tags.permissions);
  cacheLife("days");
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("permissions")
    .select("key, domain, description, is_sensitive")
    .order("domain")
    .order("key");
  if (error) throw new Error(error.message);
  return data ?? [];
}

export async function cachedProfile(userId: string) {
  "use cache: remote";
  cacheTag(tags.userProfile(userId));
  cacheLife(profileLife);
  const admin = createAdminClient();
  const { data } = await admin
    .from("profiles")
    .select("email, full_name, display_name, avatar_path, headline, phone, timezone")
    .eq("id", userId)
    .maybeSingle();
  return data;
}

export async function cachedOrganizationProfile(orgId: string) {
  "use cache: remote";
  cacheTag(tags.org(orgId));
  cacheLife(profileLife);
  const admin = createAdminClient();
  const [org, settings] = await Promise.all([
    admin.from("organizations").select("name, slug, website, created_at").eq("id", orgId).single(),
    admin.from("organization_settings").select("timezone").eq("organization_id", orgId).maybeSingle(),
  ]);
  if (org.error) throw new Error(org.error.message);
  return { ...org.data, timezone: settings.data?.timezone ?? "UTC" };
}

export async function cachedOrganizationOverview(orgId: string) {
  "use cache: remote";
  cacheTag(tags.org(orgId), tags.orgRoles(orgId));
  cacheLife(profileLife);
  const admin = createAdminClient();
  const [members, roles] = await Promise.all([
    admin
      .from("organization_memberships")
      .select("id", { count: "exact", head: true })
      .eq("organization_id", orgId)
      .eq("status", "active"),
    admin.from("roles").select("key, name").eq("organization_id", orgId).order("position"),
  ]);
  return { activeMembers: members.count ?? 0, roles: roles.data ?? [] };
}

export async function cachedRoleMatrix(orgId: string) {
  "use cache: remote";
  cacheTag(tags.orgRoles(orgId));
  cacheLife(profileLife);
  const admin = createAdminClient();
  const [roles, grants] = await Promise.all([
    admin
      .from("roles")
      .select("id, key, name, description, grants_all, is_system, is_external")
      .eq("organization_id", orgId)
      .order("position"),
    admin.from("role_permissions").select("role_id, permission_key").eq("organization_id", orgId),
  ]);
  if (roles.error) throw new Error(roles.error.message);
  return {
    roles: roles.data ?? [],
    grants: (grants.data ?? []).map((g) => `${g.role_id}:${g.permission_key}`),
  };
}

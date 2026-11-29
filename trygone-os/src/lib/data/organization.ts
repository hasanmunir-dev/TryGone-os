import "server-only";
import { getInternalOrganization as getOrganization } from "@/lib/auth/dal";
import {
  cachedOrganizationOverview,
  cachedOrganizationProfile,
  cachedPermissionCatalog,
  cachedRoleMatrix,
} from "./loaders";

// Authorized, server-cached organization reads. Each one resolves the slug
// through the caller's own memberships first (404 otherwise, and 404 for
// clients), then reads the cache by organization id. Pages import these, never the loaders.

export async function getOrganizationOverview(slug: string) {
  const org = await getOrganization(slug);
  return { org, ...(await cachedOrganizationOverview(org.id)) };
}

export async function getOrganizationProfile(slug: string) {
  const org = await getOrganization(slug);
  return { org, profile: await cachedOrganizationProfile(org.id) };
}

export async function getRoleMatrix(slug: string) {
  const org = await getOrganization(slug);
  const [matrix, catalog] = await Promise.all([cachedRoleMatrix(org.id), cachedPermissionCatalog()]);
  return { org, ...matrix, catalog };
}

"use server";

import { refresh, updateTag } from "next/cache";
import { getMyOrganizations, getUserId } from "@/lib/auth/dal";
import { tags } from "./tags";

/**
 * The header's Refresh button: drop what the server has cached for this person
 * (and the organization they're looking at), then render the page again from
 * the database. Also clears the browser's page cache.
 */
export async function refreshData(orgSlug?: string): Promise<void> {
  const user = await getUserId();
  if (!user) return;
  updateTag(tags.userOrgs(user.id));
  updateTag(tags.userProfile(user.id));
  updateTag(tags.platformAdmins);
  const org = (await getMyOrganizations()).find((o) => o.slug === orgSlug);
  if (org) {
    updateTag(tags.org(org.id));
    updateTag(tags.orgRoles(org.id));
  }
  refresh();
}

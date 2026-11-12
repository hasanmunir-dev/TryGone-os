"use server";

import { updateTag } from "next/cache";
import { getUserId, PermissionError, requirePermission } from "@/lib/auth/dal";
import { tags } from "./tags";

// Called by Client Components right after a direct (RLS-authorized) Supabase
// write, so the server cache reflects the change on the next render. Each
// one re-authorizes: a caller can only expire caches they're entitled to.

export async function profileChanged(): Promise<void> {
  const user = await getUserId();
  if (!user) return;
  updateTag(tags.userProfile(user.id));
}

export async function organizationChanged(orgSlug: string): Promise<{ ok: boolean }> {
  try {
    const org = await requirePermission(orgSlug, "org.manage");
    updateTag(tags.org(org.id));
    return { ok: true };
  } catch (e) {
    if (e instanceof PermissionError) return { ok: false };
    throw e;
  }
}

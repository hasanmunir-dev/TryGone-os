import "server-only";
import { cache } from "react";
import { notFound } from "next/navigation";
import { cacheLife, cacheTag } from "next/cache";
import type { Json } from "@/types/database.types";
import { getUserId } from "@/lib/auth/dal";
import { createAdminClient } from "@/lib/supabase/admin";
import { tags } from "@/lib/data/tags";

// Platform administration (TryGone staff). Platform admins never bypass RLS
// as themselves: every admin page and action calls requirePlatformAdmin() /
// assertPlatformAdmin(), which read public.platform_admins FRESH (never from
// a cache), and only then use the service-role client. Every change is
// written to public.platform_audit_log (append-only).

export type PlatformAdmin = { id: string; email: string };

export class PlatformAdminError extends Error {
  constructor() {
    super("Platform administrator access required");
    this.name = "PlatformAdminError";
  }
}

/** Fresh check, deduplicated within one request. */
export const getPlatformAdmin = cache(async (): Promise<PlatformAdmin | null> => {
  const user = await getUserId();
  if (!user) return null;
  const { data, error } = await createAdminClient()
    .from("platform_admins")
    .select("user_id")
    .eq("user_id", user.id)
    .maybeSingle();
  if (error) {
    console.error("[platform] admin check failed", error.message);
    return null; // fail closed
  }
  return data ? { id: user.id, email: user.email } : null;
});

/** For pages: non-admins get a 404 (the admin area doesn't reveal itself). */
export async function requirePlatformAdmin(): Promise<PlatformAdmin> {
  const admin = await getPlatformAdmin();
  if (!admin) notFound();
  return admin;
}

/** For Server Actions: throws PlatformAdminError. */
export async function assertPlatformAdmin(): Promise<PlatformAdmin> {
  const admin = await getPlatformAdmin();
  if (!admin) throw new PlatformAdminError();
  return admin;
}

/** Cached flag used ONLY to decide whether to show the "Platform admin" link. */
export async function showPlatformAdminLink(userId: string): Promise<boolean> {
  "use cache: remote";
  cacheTag(tags.platformAdmins);
  cacheLife({ stale: 300, revalidate: 60, expire: 3600 });
  const { data } = await createAdminClient().from("platform_admins").select("user_id").eq("user_id", userId).maybeSingle();
  return Boolean(data);
}

export type PlatformAction = {
  action: string; // domain.verb, e.g. organization.suspend
  targetType: "organization" | "user" | "membership" | "platform_admin" | "email" | "system";
  targetId?: string | null;
  summary: string;
  details?: Record<string, unknown>;
};

/** Append to the platform audit log. Failure to log fails the action's response loudly in logs. */
export async function logPlatformAction(actor: PlatformAdmin, entry: PlatformAction): Promise<void> {
  const { error } = await createAdminClient()
    .from("platform_audit_log")
    .insert({
      actor_id: actor.id,
      actor_email: actor.email,
      action: entry.action,
      target_type: entry.targetType,
      target_id: entry.targetId ?? null,
      summary: entry.summary.slice(0, 500),
      details: (entry.details ?? {}) as Json,
    });
  if (error) console.error("[platform] AUDIT LOG WRITE FAILED", entry.action, error.message);
}

import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";

export type DirectoryPerson = {
  userId: string;
  name: string;
  email: string;
  roles: string;
  isExternal: boolean;
  /** The member ID. Clients have none. */
  memberNumber: number | null;
  avatarPath: string | null;
};

/**
 * Active members of an organization, as the signed-in user may see them
 * (internal members see everyone; clients only the people they work with).
 */
export const getDirectory = cache(async (orgId: string): Promise<DirectoryPerson[]> => {
  const supabase = await createClient();
  const { data: rows, error } = await supabase
    .from("organization_memberships")
    .select("user_id, member_number, membership_roles(roles(name, is_external))")
    .eq("organization_id", orgId)
    .eq("status", "active");
  if (error) throw new Error(error.message);
  const { data: profiles, error: profileError } = await supabase
    .from("profiles")
    .select("id, full_name, email, avatar_path")
    .in("id", (rows ?? []).map((r) => r.user_id));
  if (profileError) throw new Error(profileError.message);
  const byId = new Map((profiles ?? []).map((p) => [p.id, p]));

  return (rows ?? [])
    .map((r) => {
      const roles = r.membership_roles.map((m) => m.roles).filter((x) => x !== null);
      const profile = byId.get(r.user_id);
      return {
        userId: r.user_id,
        name: profile?.full_name || profile?.email || "Unknown",
        email: profile?.email ?? "",
        roles: roles.map((x) => x.name).join(", "),
        isExternal: !roles.some((x) => !x.is_external),
        memberNumber: r.member_number,
        avatarPath: profile?.avatar_path ?? null,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
});

/** Pictures for any user ids the current user may see. */
export async function getAvatars(ids: string[]) {
  if (!ids.length) return new Map<string, string>();
  const supabase = await createClient();
  const { data, error } = await supabase.from("profiles").select("id, avatar_path").in("id", ids);
  if (error) throw new Error(error.message);
  return new Map((data ?? []).flatMap((p) => (p.avatar_path ? [[p.id, p.avatar_path] as const] : [])));
}

/** Names for any user ids the current user may see. */
export async function getNames(ids: (string | null)[]) {
  const wanted = [...new Set(ids.filter((id): id is string => Boolean(id)))];
  if (!wanted.length) return new Map<string, string>();
  const supabase = await createClient();
  const { data, error } = await supabase.from("profiles").select("id, full_name, email").in("id", wanted);
  if (error) throw new Error(error.message);
  return new Map((data ?? []).map((p) => [p.id, p.full_name || p.email]));
}

import "server-only";
import { getCurrentUser, type MyOrganization } from "@/lib/auth/dal";
import { can } from "@/lib/permissions/keys";
import { createClient } from "@/lib/supabase/server";

// Everything here reads with the signed-in user's client: RLS decides what
// comes back.

export type RoleOption = {
  id: string;
  key: string;
  name: string;
  isExternal: boolean;
  /** May the current user give or take away this role? */
  grantable: boolean;
};

export async function getRoleOptions(org: MyOrganization): Promise<RoleOption[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("roles")
    .select("id, key, name, grants_all, is_external, role_permissions(permission_key)")
    .eq("organization_id", org.id)
    .order("position");
  if (error) throw new Error(error.message);
  const held = new Set(org.permissions);
  return (data ?? []).map((r) => ({
    id: r.id,
    key: r.key,
    name: r.name,
    isExternal: r.is_external,
    grantable: org.isOwner || (!r.grants_all && r.role_permissions.every((p) => held.has(p.permission_key))),
  }));
}

/** Projects the current user manages, so can add people to. */
export async function getManagedProjects(org: MyOrganization) {
  const [user, supabase] = await Promise.all([getCurrentUser(), createClient()]);
  const { data, error } = await supabase
    .from("projects")
    .select("id, key, name, lead_user_id, project_members(user_id, role)")
    .eq("organization_id", org.id)
    .is("deleted_at", null)
    .order("name");
  if (error) throw new Error(error.message);
  const all = can(org, "projects.manage_all");
  return (data ?? [])
    .filter(
      (p) =>
        all ||
        p.lead_user_id === user.id ||
        p.project_members.some((m) => m.user_id === user.id && m.role === "lead"),
    )
    .map((p) => ({ id: p.id, key: p.key, name: p.name }));
}

export async function getMembers(orgId: string) {
  const supabase = await createClient();
  const { data: memberships, error } = await supabase
    .from("organization_memberships")
    .select("id, user_id, status, joined_at, member_number, membership_roles(role_id)")
    .eq("organization_id", orgId)
    .neq("status", "removed")
    .order("joined_at");
  if (error) throw new Error(error.message);

  const ids = (memberships ?? []).map((m) => m.user_id);
  const { data: profiles, error: profileError } = await supabase.from("profiles").select("id, full_name, email, avatar_path").in("id", ids);
  if (profileError) throw new Error(profileError.message);
  const byId = new Map((profiles ?? []).map((p) => [p.id, p]));

  return (memberships ?? []).map((m) => ({
    membershipId: m.id,
    userId: m.user_id,
    status: m.status,
    joinedAt: m.joined_at,
    memberNumber: m.member_number,
    roleIds: m.membership_roles.map((r) => r.role_id),
    name: byId.get(m.user_id)?.full_name ?? null,
    email: byId.get(m.user_id)?.email ?? "",
    avatarPath: byId.get(m.user_id)?.avatar_path ?? null,
  }));
}

export async function getPendingInvitations(orgId: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("organization_invitations")
    .select("id, email, expires_at, created_at, organization_invitation_roles(role_id)")
    .eq("organization_id", orgId)
    .in("status", ["pending", "expired"])
    .order("created_at", { ascending: false });
  if (error) throw new Error(error.message);
  const now = Date.now();
  return (data ?? []).map((i) => ({
    id: i.id,
    email: i.email,
    expiresAt: i.expires_at,
    expired: new Date(i.expires_at).getTime() <= now,
    roleIds: i.organization_invitation_roles.map((r) => r.role_id),
  }));
}

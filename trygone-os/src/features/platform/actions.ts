"use server";

import { updateTag } from "next/cache";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { assertPlatformAdmin, logPlatformAction, PlatformAdminError, type PlatformAdmin } from "@/lib/platform/admin";
import { tags } from "@/lib/data/tags";
import { serverEnv } from "@/lib/env.server";
import { publicEnv } from "@/lib/env";
import { emailPasswordReset } from "@/lib/auth/account-emails";
import { createClient } from "@/lib/supabase/server";
import type { FormValues } from "@/lib/form-values";
import { inviteUrl, sendInvitationEmail } from "@/features/invitations/send";
import { slugSchema } from "@/features/organizations/slug";

// Platform admin mutations. Each one: validate input → fresh admin check →
// service-role write → audit log → expire affected caches.
// The service role is "trusted" in the database, so guards that protect
// members (e.g. last-owner) are re-implemented here explicitly.

export type ActionResult = { ok: true; message: string } | { ok: false; error: string };

const uuid = z.uuid();

async function run(fn: (admin: PlatformAdmin) => Promise<ActionResult>): Promise<ActionResult> {
  try {
    return await fn(await assertPlatformAdmin());
  } catch (e) {
    if (e instanceof PlatformAdminError) return { ok: false, error: "Platform administrator access required." };
    if (e instanceof z.ZodError) return { ok: false, error: e.issues[0]?.message ?? "Invalid input." };
    console.error("[platform action]", e);
    return { ok: false, error: e instanceof Error ? e.message : "Something went wrong." };
  }
}

async function orgName(orgId: string) {
  const { data } = await createAdminClient().from("organizations").select("name, slug").eq("id", orgId).maybeSingle();
  if (!data) throw new Error("Organization not found.");
  return data;
}

/** Expire every cache that shows this organization (all members' switchers too). */
async function expireOrganization(orgId: string) {
  updateTag(tags.org(orgId));
  updateTag(tags.orgRoles(orgId));
  const { data } = await createAdminClient().from("organization_memberships").select("user_id").eq("organization_id", orgId);
  for (const m of data ?? []) updateTag(tags.userOrgs(m.user_id));
}

async function activeOwnerCount(orgId: string, excludingMembershipId?: string) {
  const { data, error } = await createAdminClient()
    .from("organization_memberships")
    .select("id, membership_roles(role:roles(grants_all))")
    .eq("organization_id", orgId)
    .eq("status", "active");
  if (error) throw new Error(error.message);
  return (data ?? []).filter(
    (m) => m.id !== excludingMembershipId && (m.membership_roles ?? []).some((mr) => mr.role?.grants_all),
  ).length;
}

// ---------------------------------------------------------------------------
// Organizations
// ---------------------------------------------------------------------------
export async function suspendOrganization(input: { orgId: string; reason: string }) {
  return run(async (admin) => {
    const { orgId, reason } = z.object({ orgId: uuid, reason: z.string().trim().min(3, "Give a reason (shown in the audit log).").max(500) }).parse(input);
    const org = await orgName(orgId);
    const { error } = await createAdminClient()
      .from("organizations")
      .update({ suspended_at: new Date().toISOString(), suspended_reason: reason })
      .eq("id", orgId);
    if (error) throw new Error(error.message);
    await logPlatformAction(admin, { action: "organization.suspend", targetType: "organization", targetId: orgId, summary: `Suspended ${org.name}`, details: { reason } });
    await expireOrganization(orgId);
    return { ok: true, message: `${org.name} is suspended. Its members are locked out.` };
  });
}

export async function reactivateOrganization(input: { orgId: string }) {
  return run(async (admin) => {
    const { orgId } = z.object({ orgId: uuid }).parse(input);
    const org = await orgName(orgId);
    const { error } = await createAdminClient().from("organizations").update({ suspended_at: null, suspended_reason: null }).eq("id", orgId);
    if (error) throw new Error(error.message);
    await logPlatformAction(admin, { action: "organization.reactivate", targetType: "organization", targetId: orgId, summary: `Reactivated ${org.name}` });
    await expireOrganization(orgId);
    return { ok: true, message: `${org.name} is active again.` };
  });
}

export async function archiveOrganization(input: { orgId: string; confirmSlug: string }) {
  return run(async (admin) => {
    const { orgId, confirmSlug } = z.object({ orgId: uuid, confirmSlug: z.string() }).parse(input);
    const org = await orgName(orgId);
    if (confirmSlug.trim() !== org.slug) return { ok: false, error: `Type ${org.slug} to confirm.` };
    const { error } = await createAdminClient().from("organizations").update({ deleted_at: new Date().toISOString() }).eq("id", orgId);
    if (error) throw new Error(error.message);
    await logPlatformAction(admin, { action: "organization.archive", targetType: "organization", targetId: orgId, summary: `Archived ${org.name}` });
    await expireOrganization(orgId);
    return { ok: true, message: `${org.name} is archived. Its data is kept and can be restored.` };
  });
}

export async function restoreOrganization(input: { orgId: string }) {
  return run(async (admin) => {
    const { orgId } = z.object({ orgId: uuid }).parse(input);
    const org = await orgName(orgId);
    const { error } = await createAdminClient().from("organizations").update({ deleted_at: null }).eq("id", orgId);
    if (error) throw new Error(error.message);
    await logPlatformAction(admin, { action: "organization.restore", targetType: "organization", targetId: orgId, summary: `Restored ${org.name}` });
    await expireOrganization(orgId);
    return { ok: true, message: `${org.name} is restored.` };
  });
}

export async function renameOrganization(input: { orgId: string; name: string }) {
  return run(async (admin) => {
    const { orgId, name } = z.object({ orgId: uuid, name: z.string().trim().min(2).max(120) }).parse(input);
    const org = await orgName(orgId);
    const { error } = await createAdminClient().from("organizations").update({ name }).eq("id", orgId);
    if (error) throw new Error(error.message);
    await logPlatformAction(admin, { action: "organization.rename", targetType: "organization", targetId: orgId, summary: `Renamed ${org.name} to ${name}`, details: { from: org.name, to: name } });
    await expireOrganization(orgId);
    return { ok: true, message: "Organization renamed." };
  });
}

// ---------------------------------------------------------------------------
// Members of an organization
// ---------------------------------------------------------------------------
export async function addOrganizationMember(input: { orgId: string; email: string; roleKey: string }) {
  return run(async (admin) => {
    const { orgId, email, roleKey } = z
      .object({ orgId: uuid, email: z.email("Enter a valid email.").transform((v) => v.trim().toLowerCase()), roleKey: z.string().regex(/^[a-z0-9_]{2,40}$/) })
      .parse(input);
    const db = createAdminClient();
    const org = await orgName(orgId);
    const [{ data: profile }, { data: role }] = await Promise.all([
      db.from("profiles").select("id").eq("email", email).maybeSingle(),
      db.from("roles").select("id, name").eq("organization_id", orgId).eq("key", roleKey).maybeSingle(),
    ]);
    if (!profile) {
      return { ok: false, error: `No account uses ${email} yet. Open the workspace and invite them from People.` };
    }
    if (!role) return { ok: false, error: "That role doesn't exist in this organization." };

    const { data: membership, error } = await db
      .from("organization_memberships")
      .upsert({ organization_id: orgId, user_id: profile.id, status: "active", removed_at: null, invited_by: admin.id }, { onConflict: "organization_id,user_id" })
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    const { error: roleError } = await db
      .from("membership_roles")
      .upsert({ membership_id: membership.id, role_id: role.id, organization_id: orgId, assigned_by: admin.id }, { onConflict: "membership_id,role_id" });
    if (roleError) throw new Error(roleError.message);

    await logPlatformAction(admin, {
      action: "membership.add",
      targetType: "organization",
      targetId: orgId,
      summary: `Added ${email} to ${org.name} as ${role.name}`,
      details: { user_id: profile.id, role: roleKey },
    });
    updateTag(tags.userOrgs(profile.id));
    updateTag(tags.org(orgId));
    return { ok: true, message: `${email} is now ${role.name} of ${org.name}.` };
  });
}

export async function setMemberRole(input: { orgId: string; membershipId: string; roleKey: string }) {
  return run(async (admin) => {
    const { orgId, membershipId, roleKey } = z.object({ orgId: uuid, membershipId: uuid, roleKey: z.string().regex(/^[a-z0-9_]{2,40}$/) }).parse(input);
    const db = createAdminClient();
    const org = await orgName(orgId);
    const [{ data: membership }, { data: role }] = await Promise.all([
      db.from("organization_memberships").select("id, user_id, status").eq("id", membershipId).eq("organization_id", orgId).maybeSingle(),
      db.from("roles").select("id, name, grants_all").eq("organization_id", orgId).eq("key", roleKey).maybeSingle(),
    ]);
    if (!membership) return { ok: false, error: "Member not found." };
    if (!role) return { ok: false, error: "Role not found." };
    // Only the sole owner is protected. A new organization may have none yet.
    const demotesLastOwner =
      !role.grants_all && (await activeOwnerCount(orgId, membershipId)) === 0 && (await activeOwnerCount(orgId)) > 0;
    if (demotesLastOwner) {
      return { ok: false, error: "This is the last owner. Make someone else Owner first." };
    }

    const { error: delError } = await db.from("membership_roles").delete().eq("membership_id", membershipId).neq("role_id", role.id);
    if (delError) throw new Error(delError.message);
    const { error } = await db
      .from("membership_roles")
      .upsert({ membership_id: membershipId, role_id: role.id, organization_id: orgId, assigned_by: admin.id }, { onConflict: "membership_id,role_id" });
    if (error) throw new Error(error.message);

    await logPlatformAction(admin, {
      action: "membership.set_role",
      targetType: "organization",
      targetId: orgId,
      summary: `Set a member of ${org.name} to ${role.name}`,
      details: { membership_id: membershipId, user_id: membership.user_id, role: roleKey },
    });
    updateTag(tags.userOrgs(membership.user_id));
    updateTag(tags.org(orgId));
    return { ok: true, message: `Role changed to ${role.name}.` };
  });
}

export async function removeMember(input: { orgId: string; membershipId: string }) {
  return run(async (admin) => {
    const { orgId, membershipId } = z.object({ orgId: uuid, membershipId: uuid }).parse(input);
    const db = createAdminClient();
    const org = await orgName(orgId);
    const { data: membership } = await db.from("organization_memberships").select("user_id, status").eq("id", membershipId).eq("organization_id", orgId).maybeSingle();
    if (!membership) return { ok: false, error: "Member not found." };
    const owners = await activeOwnerCount(orgId);
    const isOwner = owners !== (await activeOwnerCount(orgId, membershipId));
    if (isOwner && owners <= 1) return { ok: false, error: "This is the last owner. Make someone else Owner first." };

    const { error } = await db.from("organization_memberships").update({ status: "removed" }).eq("id", membershipId);
    if (error) throw new Error(error.message);
    await logPlatformAction(admin, {
      action: "membership.remove",
      targetType: "organization",
      targetId: orgId,
      summary: `Removed a member from ${org.name}`,
      details: { membership_id: membershipId, user_id: membership.user_id },
    });
    updateTag(tags.userOrgs(membership.user_id));
    updateTag(tags.org(orgId));
    return { ok: true, message: "Member removed." };
  });
}

// ---------------------------------------------------------------------------
// Users and platform admins
// ---------------------------------------------------------------------------
async function userEmail(userId: string) {
  const { data } = await createAdminClient().from("profiles").select("email").eq("id", userId).maybeSingle();
  if (!data) throw new Error("User not found.");
  return data.email;
}

async function isAdmin(userId: string) {
  const { data } = await createAdminClient().from("platform_admins").select("user_id").eq("user_id", userId).maybeSingle();
  return Boolean(data);
}

export async function grantPlatformAdmin(input: { userId: string; note?: string }) {
  return run(async (admin) => {
    const { userId, note } = z.object({ userId: uuid, note: z.string().trim().max(200).optional() }).parse(input);
    const email = await userEmail(userId);
    const { error } = await createAdminClient()
      .from("platform_admins")
      .upsert({ user_id: userId, granted_by: admin.id, note: note || null }, { onConflict: "user_id" });
    if (error) throw new Error(error.message);
    await logPlatformAction(admin, { action: "platform_admin.grant", targetType: "platform_admin", targetId: userId, summary: `Made ${email} a platform admin`, details: { note } });
    updateTag(tags.platformAdmins);
    return { ok: true, message: `${email} is now a platform admin.` };
  });
}

export async function revokePlatformAdmin(input: { userId: string }) {
  return run(async (admin) => {
    const { userId } = z.object({ userId: uuid }).parse(input);
    const db = createAdminClient();
    const email = await userEmail(userId);
    const { count } = await db.from("platform_admins").select("user_id", { count: "exact", head: true });
    if ((count ?? 0) <= 1) return { ok: false, error: "There must always be at least one platform admin." };
    const { error } = await db.from("platform_admins").delete().eq("user_id", userId);
    if (error) throw new Error(error.message);
    await logPlatformAction(admin, { action: "platform_admin.revoke", targetType: "platform_admin", targetId: userId, summary: `Removed platform admin from ${email}` });
    updateTag(tags.platformAdmins);
    return { ok: true, message: userId === admin.id ? "You are no longer a platform admin." : `${email} is no longer a platform admin.` };
  });
}

export async function banUser(input: { userId: string; reason: string }) {
  return run(async (admin) => {
    const { userId, reason } = z.object({ userId: uuid, reason: z.string().trim().min(3, "Give a reason.").max(500) }).parse(input);
    if (userId === admin.id) return { ok: false, error: "You can't block yourself." };
    if (await isAdmin(userId)) return { ok: false, error: "Remove their platform admin access first." };
    const email = await userEmail(userId);
    // Blocks sign-in and token refresh; existing access tokens expire within the JWT lifetime.
    const { error } = await createAdminClient().auth.admin.updateUserById(userId, { ban_duration: "876000h" });
    if (error) throw new Error(error.message);
    await logPlatformAction(admin, { action: "user.block", targetType: "user", targetId: userId, summary: `Blocked ${email}`, details: { reason } });
    return { ok: true, message: `${email} can no longer sign in.` };
  });
}

export async function unbanUser(input: { userId: string }) {
  return run(async (admin) => {
    const { userId } = z.object({ userId: uuid }).parse(input);
    const email = await userEmail(userId);
    const { error } = await createAdminClient().auth.admin.updateUserById(userId, { ban_duration: "none" });
    if (error) throw new Error(error.message);
    await logPlatformAction(admin, { action: "user.unblock", targetType: "user", targetId: userId, summary: `Unblocked ${email}` });
    return { ok: true, message: `${email} can sign in again.` };
  });
}

export async function sendPasswordReset(input: { userId: string }) {
  return run(async (admin) => {
    const { userId } = z.object({ userId: uuid }).parse(input);
    const email = await userEmail(userId);
    if (!(await emailPasswordReset(email))) {
      return { ok: false, error: "The email wasn't sent. Check the email logs, or wait a few minutes." };
    }
    await logPlatformAction(admin, { action: "user.password_reset", targetType: "user", targetId: userId, summary: `Sent a password reset to ${email}` });
    return { ok: true, message: `Password reset email sent to ${email}.` };
  });
}

// ---------------------------------------------------------------------------
// Email operations
// ---------------------------------------------------------------------------
export async function requeueFailedEmails() {
  return run(async (admin) => {
    const { data, error } = await createAdminClient()
      .from("email_outbox")
      .update({ status: "queued", attempts: 0, next_attempt_at: new Date().toISOString(), last_error: null, locked_at: null })
      .eq("status", "failed")
      .select("id");
    if (error) throw new Error(error.message);
    const n = data?.length ?? 0;
    await logPlatformAction(admin, { action: "email.requeue_failed", targetType: "email", summary: `Re-queued ${n} failed email${n === 1 ? "" : "s"}` });
    return { ok: true, message: `${n} email${n === 1 ? "" : "s"} queued again.` };
  });
}

export async function dispatchEmailsNow() {
  return run(async (admin) => {
    const res = await fetch(`${publicEnv.appUrl}/api/internal/email/dispatch`, {
      method: "POST",
      headers: { authorization: `Bearer ${serverEnv.internalApiSecret}`, "content-type": "application/json" },
      body: "{}",
      cache: "no-store",
    });
    const body = (await res.json().catch(() => ({}))) as Record<string, number>;
    if (!res.ok) return { ok: false, error: `Dispatcher returned ${res.status}.` };
    await logPlatformAction(admin, { action: "email.dispatch", targetType: "email", summary: `Ran the email dispatcher`, details: body });
    return { ok: true, message: `Claimed ${body.claimed ?? 0}, sent ${body.sent ?? 0}, retrying ${body.retried ?? 0}, failed ${body.failed ?? 0}.` };
  });
}

export async function clearErrorLog() {
  return run(async (admin) => {
    const { data, error } = await createAdminClient().from("app_errors").delete().not("id", "is", null).select("id");
    if (error) throw new Error(error.message);
    const n = data?.length ?? 0;
    await logPlatformAction(admin, { action: "system.clear_errors", targetType: "system", summary: `Cleared ${n} recorded errors` });
    return { ok: true, message: `${n} error${n === 1 ? "" : "s"} cleared.` };
  });
}

// ---------------------------------------------------------------------------
// Access requests. The database functions check the super admin themselves, so
// they run with the signed-in user's session.
// ---------------------------------------------------------------------------
export type Approval = { link: string; emailed: boolean };

export async function approveAccessRequest(input: {
  requestId: string;
  name: string;
  slug: string;
}): Promise<{ ok: true; message: string; data: Approval } | { ok: false; error: string }> {
  try {
    const admin = await assertPlatformAdmin();
    const data = z
      .object({ requestId: uuid, name: z.string().trim().min(2, "Name the organization.").max(120), slug: slugSchema })
      .parse(input);
    const supabase = await createClient();
    const { data: rows, error } = await supabase.rpc("approve_access_request", {
      p_request_id: data.requestId,
      p_name: data.name,
      p_slug: data.slug,
    });
    const approved = rows?.[0];
    if (error || !approved) {
      if (error?.code === "23505") return { ok: false, error: "That workspace address is taken. Choose another." };
      return { ok: false, error: error?.message ?? "The request couldn't be approved." };
    }
    await logPlatformAction(admin, {
      action: "organization.approve_request",
      targetType: "organization",
      targetId: approved.organization_id,
      summary: `Approved ${data.name} for ${approved.email}`,
    });
    const problem = await sendInvitationEmail({
      email: approved.email,
      token: approved.token,
      organizationId: approved.organization_id,
      organizationName: data.name,
      inviterName: "TryGone",
      roleName: "Owner",
      expiresAt: approved.expires_at,
    });
    return {
      ok: true,
      message: `${data.name} was created.`,
      data: { link: inviteUrl(approved.token), emailed: !problem },
    };
  } catch (e) {
    if (e instanceof PlatformAdminError) return { ok: false, error: "Platform administrator access required." };
    if (e instanceof z.ZodError) return { ok: false, error: e.issues[0]?.message ?? "Invalid input." };
    console.error("[approve request]", e);
    return { ok: false, error: "Something went wrong." };
  }
}

export async function declineAccessRequest(ctx: { requestId: string }, values: FormValues): Promise<ActionResult> {
  return run(async (admin) => {
    const data = z.object({ requestId: uuid, note: z.string().trim().max(500) }).parse({ ...ctx, ...values });
    const supabase = await createClient();
    const { error } = await supabase.rpc("decline_access_request", {
      p_request_id: data.requestId,
      p_note: data.note || undefined,
    });
    if (error) return { ok: false, error: error.message };
    await logPlatformAction(admin, {
      action: "organization.decline_request",
      targetType: "organization",
      targetId: data.requestId,
      summary: "Declined an access request",
      details: { note: data.note },
    });
    return { ok: true, message: "Request declined." };
  });
}

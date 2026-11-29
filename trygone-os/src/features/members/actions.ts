"use server";

import { updateTag } from "next/cache";
import { z } from "zod";
import { getCurrentUser, requirePermission } from "@/lib/auth/dal";
import { ActionError, dbError, runAction } from "@/lib/action";
import type { ActionResult } from "@/lib/action-result";
import { tags } from "@/lib/data/tags";
import { createClient } from "@/lib/supabase/server";
import { inviteUrl, sendInvitationEmail } from "@/features/invitations/send";

const uuid = z.uuid();
const MAX_PER_BATCH = 20;

export type InviteOutcome = {
  email: string;
  /** Present when the invitation exists: share it if the email didn't arrive. */
  link?: string;
  /** Why it failed, or why the email didn't go out. */
  problem?: string;
  emailed: boolean;
};

const inviteSchema = z.object({
  orgSlug: z.string(),
  emails: z.string().max(4000),
  roleId: uuid,
  message: z.string().trim().max(500, "Keep the message under 500 characters.").optional(),
  projectIds: z.array(uuid).max(50),
  projectAccess: z.enum(["viewer", "member"]),
  sendEmail: z.boolean(),
});

export async function inviteMembers(input: z.input<typeof inviteSchema>): Promise<ActionResult<InviteOutcome[]>> {
  return runAction(async () => {
    const data = inviteSchema.parse(input);
    const org = await requirePermission(data.orgSlug, "members.invite");

    const emails = [...new Set(data.emails.split(/[\s,;]+/).map((e) => e.trim().toLowerCase()).filter(Boolean))];
    if (emails.length === 0) throw new ActionError("Enter at least one email address.");
    if (emails.length > MAX_PER_BATCH) throw new ActionError(`Invite up to ${MAX_PER_BATCH} people at a time.`);
    const invalid = emails.filter((e) => !z.email().safeParse(e).success);
    if (invalid.length) throw new ActionError(`Check these addresses: ${invalid.join(", ")}`);

    const [user, supabase] = await Promise.all([getCurrentUser(), createClient()]);
    const { data: role } = await supabase
      .from("roles")
      .select("name, is_external")
      .eq("id", data.roleId)
      .eq("organization_id", org.id)
      .maybeSingle();
    if (!role) throw new ActionError("That role doesn't exist.");

    const outcomes: InviteOutcome[] = [];
    // One at a time: respects Resend's rate limit and keeps errors per address.
    for (const email of emails) {
      const { data: rows, error } = await supabase.rpc("create_invitation", {
        p_organization_id: org.id,
        p_email: email,
        p_role_ids: [data.roleId],
        p_message: data.message || undefined,
      });
      const invitation = rows?.[0];
      if (error || !invitation) {
        outcomes.push({ email, emailed: false, problem: error ? dbError(error).message : "Not invited." });
        continue;
      }

      if (data.projectIds.length) {
        const { error: projectError } = await supabase.rpc("set_invitation_projects", {
          p_invitation_id: invitation.invitation_id,
          p_project_ids: data.projectIds,
          p_access: data.projectAccess,
        });
        if (projectError) {
          await supabase.rpc("revoke_invitation", { p_invitation_id: invitation.invitation_id });
          outcomes.push({ email, emailed: false, problem: dbError(projectError).message });
          continue;
        }
      }

      let problem: string | null = null;
      if (data.sendEmail) {
        problem = await sendInvitationEmail({
          email,
          token: invitation.token,
          organizationId: org.id,
          organizationName: org.name,
          inviterName: role.is_external ? org.name : (user.fullName ?? user.email),
          roleName: role.name,
          expiresAt: invitation.expires_at,
          message: data.message,
        });
      }
      outcomes.push({
        email,
        link: inviteUrl(invitation.token),
        emailed: data.sendEmail && !problem,
        problem: problem ?? undefined,
      });
    }

    return { ok: true, data: outcomes };
  });
}

/** Issue a new link (the old one stops working) and optionally email it. */
export async function resendInvitation(input: {
  orgSlug: string;
  invitationId: string;
  sendEmail: boolean;
}): Promise<ActionResult<InviteOutcome>> {
  return runAction(async () => {
    const data = z.object({ orgSlug: z.string(), invitationId: uuid, sendEmail: z.boolean() }).parse(input);
    const org = await requirePermission(data.orgSlug, "members.invite");
    const [user, supabase] = await Promise.all([getCurrentUser(), createClient()]);

    const { data: invitation } = await supabase
      .from("organization_invitations")
      .select("email, message, organization_invitation_roles(role_id)")
      .eq("id", data.invitationId)
      .eq("organization_id", org.id)
      .maybeSingle();
    if (!invitation) throw new ActionError("Invitation not found.");

    const { data: rows, error } = await supabase.rpc("resend_invitation", { p_invitation_id: data.invitationId });
    if (error) throw dbError(error);
    const fresh = rows?.[0];
    if (!fresh) throw new ActionError("Couldn't create a new link.");

    let problem: string | null = null;
    if (data.sendEmail) {
      const { data: roles } = await supabase
        .from("roles")
        .select("name, is_external")
        .in("id", invitation.organization_invitation_roles.map((r) => r.role_id));
      const forClient = Boolean(roles?.length) && roles!.every((r) => r.is_external);
      problem = await sendInvitationEmail({
        email: invitation.email,
        token: fresh.token,
        organizationId: org.id,
        organizationName: org.name,
        inviterName: forClient ? org.name : (user.fullName ?? user.email),
        roleName: roles?.map((r) => r.name).join(", ") || "Member",
        expiresAt: fresh.expires_at,
        message: invitation.message,
      });
    }

    return {
      ok: true,
      data: {
        email: invitation.email,
        link: inviteUrl(fresh.token),
        emailed: data.sendEmail && !problem,
        problem: problem ?? undefined,
      },
    };
  });
}

export async function revokeInvitation(input: { orgSlug: string; invitationId: string }): Promise<ActionResult> {
  return runAction(async () => {
    const data = z.object({ orgSlug: z.string(), invitationId: uuid }).parse(input);
    await requirePermission(data.orgSlug, "members.invite");
    const supabase = await createClient();
    const { error } = await supabase.rpc("revoke_invitation", { p_invitation_id: data.invitationId });
    if (error) throw dbError(error);
    return { ok: true, message: "Invitation revoked." };
  });
}

export async function changeMemberRole(input: {
  orgSlug: string;
  membershipId: string;
  roleId: string;
}): Promise<ActionResult> {
  return runAction(async () => {
    const data = z.object({ orgSlug: z.string(), membershipId: uuid, roleId: uuid }).parse(input);
    const org = await requirePermission(data.orgSlug, "roles.assign");
    const supabase = await createClient();
    const { data: member } = await supabase
      .from("organization_memberships")
      .select("user_id")
      .eq("id", data.membershipId)
      .eq("organization_id", org.id)
      .maybeSingle();
    if (!member) throw new ActionError("Member not found.");

    const { error } = await supabase.rpc("set_member_role", {
      p_membership_id: data.membershipId,
      p_role_id: data.roleId,
    });
    if (error) throw dbError(error);
    updateTag(tags.userOrgs(member.user_id));
    updateTag(tags.org(org.id));
    return { ok: true, message: "Role changed." };
  });
}

export async function removeMember(input: { orgSlug: string; membershipId: string }): Promise<ActionResult> {
  return runAction(async () => {
    const data = z.object({ orgSlug: z.string(), membershipId: uuid }).parse(input);
    const org = await requirePermission(data.orgSlug, "members.manage");
    const supabase = await createClient();
    const { data: rows, error } = await supabase
      .from("organization_memberships")
      .update({ status: "removed" })
      .eq("id", data.membershipId)
      .eq("organization_id", org.id)
      .select("user_id");
    if (error) throw dbError(error);
    if (!rows?.length) throw new ActionError("Member not found.");
    updateTag(tags.userOrgs(rows[0].user_id));
    updateTag(tags.org(org.id));
    return { ok: true, message: "Member removed." };
  });
}

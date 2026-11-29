"use server";

import { z } from "zod";
import { getUserId, requirePermission } from "@/lib/auth/dal";
import { ActionError, dbError, runAction } from "@/lib/action";
import type { ActionResult } from "@/lib/action-result";
import type { FormValues } from "@/lib/form-values";
import { createClient } from "@/lib/supabase/server";

const uuid = z.uuid();
const name = z.string().trim().min(2, "Use at least 2 characters.").max(80);
const note = z.string().trim().max(500);
const NOT_ALLOWED = "You don't have permission to do that.";

/** A URL-safe unique-enough identifier; the database enforces uniqueness per organization. */
const slugify = (value: string) => {
  const slug = value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 50);
  return slug.length >= 2 ? slug : `x-${crypto.randomUUID().slice(0, 8)}`;
};

// ---------------------------------------------------------------------------
// Departments
// ---------------------------------------------------------------------------
const departmentSchema = z.object({ name, description: note, headUserId: z.union([z.literal(""), uuid]) });

export async function saveDepartment(
  ctx: { orgSlug: string; departmentId?: string },
  values: FormValues,
): Promise<ActionResult> {
  return runAction(async () => {
    const data = departmentSchema.parse(values);
    const org = await requirePermission(ctx.orgSlug, "departments.manage");
    const supabase = await createClient();
    const row = { name: data.name, description: data.description || null, head_user_id: data.headUserId || null };
    if (ctx.departmentId) {
      const { data: rows, error } = await supabase
        .from("departments")
        .update(row)
        .eq("id", uuid.parse(ctx.departmentId))
        .eq("organization_id", org.id)
        .select("id");
      if (error) throw dbError(error);
      if (!rows.length) throw new ActionError(NOT_ALLOWED);
    } else {
      const { error } = await supabase
        .from("departments")
        .insert({ ...row, organization_id: org.id, slug: slugify(data.name) });
      if (error) throw dbError(error, "A department with that name already exists.");
    }
    return { ok: true, message: "Department saved." };
  });
}

export async function deleteDepartment(ctx: { orgSlug: string; departmentId: string }): Promise<ActionResult> {
  return runAction(async () => {
    const org = await requirePermission(ctx.orgSlug, "departments.manage");
    const supabase = await createClient();
    const { data: rows, error } = await supabase
      .from("departments")
      .delete()
      .eq("id", uuid.parse(ctx.departmentId))
      .eq("organization_id", org.id)
      .select("id");
    if (error?.code === "23503") throw new ActionError("Move its teams and people to another department first.");
    if (error) throw dbError(error);
    if (!rows.length) throw new ActionError(NOT_ALLOWED);
    return { ok: true, message: "Department deleted." };
  });
}

// ---------------------------------------------------------------------------
// Teams
// ---------------------------------------------------------------------------
const teamSchema = z.object({
  name,
  description: note,
  departmentId: z.union([z.literal(""), uuid]),
  isPrivate: z.string(),
});

const teamRow = (data: z.infer<typeof teamSchema>) => ({
  name: data.name,
  description: data.description || null,
  department_id: data.departmentId || null,
  is_private: data.isPrivate === "on",
});

export async function createTeam(ctx: { orgSlug: string }, values: FormValues): Promise<ActionResult<{ href: string }>> {
  return runAction(async () => {
    const data = teamSchema.parse(values);
    const org = await requirePermission(ctx.orgSlug, "teams.manage");
    const [user, supabase] = await Promise.all([getUserId(), createClient()]);
    const { data: team, error } = await supabase
      .from("teams")
      .insert({ ...teamRow(data), organization_id: org.id, slug: slugify(data.name), created_by: user?.id })
      .select("id")
      .single();
    if (error) throw dbError(error, "A team with that name already exists.");
    return { ok: true, message: "Team created.", data: { href: `/o/${org.slug}/teams/${team.id}` } };
  });
}

/** Team managers, or a lead of this team (enforced by the database). */
export async function updateTeam(ctx: { teamId: string }, values: FormValues): Promise<ActionResult> {
  return runAction(async () => {
    const data = teamSchema.parse(values);
    const supabase = await createClient();
    const { data: rows, error } = await supabase
      .from("teams")
      .update(teamRow(data))
      .eq("id", uuid.parse(ctx.teamId))
      .select("id");
    if (error) throw dbError(error);
    if (!rows.length) throw new ActionError(NOT_ALLOWED);
    return { ok: true, message: "Team saved." };
  });
}

export async function deleteTeam(ctx: { orgSlug: string; teamId: string }): Promise<ActionResult> {
  return runAction(async () => {
    const org = await requirePermission(ctx.orgSlug, "teams.manage");
    const supabase = await createClient();
    const { data: rows, error } = await supabase
      .from("teams")
      .delete()
      .eq("id", uuid.parse(ctx.teamId))
      .eq("organization_id", org.id)
      .select("id");
    if (error) throw dbError(error);
    if (!rows.length) throw new ActionError(NOT_ALLOWED);
    return { ok: true, message: "Team deleted." };
  });
}

export async function addTeamMembers(
  ctx: { organizationId: string; teamId: string },
  values: FormValues,
): Promise<ActionResult> {
  return runAction(async () => {
    const data = z
      .object({
        organizationId: uuid,
        teamId: uuid,
        userIds: z.array(uuid).min(1, "Choose at least one person.").max(100),
        role: z.enum(["member", "lead"]),
      })
      .parse({ ...ctx, ...values });
    const [user, supabase] = await Promise.all([getUserId(), createClient()]);
    const { error } = await supabase.from("team_members").insert(
      data.userIds.map((userId) => ({
        team_id: data.teamId,
        organization_id: data.organizationId,
        user_id: userId,
        role: data.role,
        added_by: user?.id,
      })),
    );
    if (error) throw dbError(error, "Someone you chose is already in the team.");
    return { ok: true, message: "Added to the team." };
  });
}

export async function setTeamRole(ctx: { teamId: string; userId: string; role: "lead" | "member" }): Promise<ActionResult> {
  return runAction(async () => {
    const data = z.object({ teamId: uuid, userId: uuid, role: z.enum(["lead", "member"]) }).parse(ctx);
    const supabase = await createClient();
    const { data: rows, error } = await supabase
      .from("team_members")
      .update({ role: data.role })
      .eq("team_id", data.teamId)
      .eq("user_id", data.userId)
      .select("user_id");
    if (error) throw dbError(error);
    if (!rows.length) throw new ActionError(NOT_ALLOWED);
    return { ok: true, message: "Team role changed." };
  });
}

export async function removeTeamMember(ctx: { teamId: string; userId: string }): Promise<ActionResult> {
  return runAction(async () => {
    const data = z.object({ teamId: uuid, userId: uuid }).parse(ctx);
    const supabase = await createClient();
    const { data: rows, error } = await supabase
      .from("team_members")
      .delete()
      .eq("team_id", data.teamId)
      .eq("user_id", data.userId)
      .select("user_id");
    if (error) throw dbError(error);
    if (!rows.length) throw new ActionError(NOT_ALLOWED);
    return { ok: true, message: "Removed from the team." };
  });
}

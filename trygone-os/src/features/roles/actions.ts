"use server";

import { updateTag } from "next/cache";
import { z } from "zod";
import { requirePermission } from "@/lib/auth/dal";
import { dbError, runAction } from "@/lib/action";
import type { ActionResult } from "@/lib/action-result";
import type { FormValues } from "@/lib/form-values";
import { tags } from "@/lib/data/tags";
import { createClient } from "@/lib/supabase/server";
import { PERMISSIONS } from "@/lib/permissions/keys";

const uuid = z.uuid();

/** Role changes affect every member's permissions: expire both caches. */
function expireRoles(orgId: string) {
  updateTag(tags.orgRoles(orgId));
  updateTag(tags.org(orgId)); // membership caches are tagged with the organization
}

export async function saveRole(ctx: { orgSlug: string; roleId?: string }, values: FormValues): Promise<ActionResult> {
  return runAction(async () => {
    const data = z
      .object({
        name: z.string().trim().min(2, "Use at least 2 characters.").max(60),
        description: z.string().trim().max(300),
        permissions: z.array(z.enum(PERMISSIONS)),
      })
      .parse(values);
    const org = await requirePermission(ctx.orgSlug, "roles.manage");
    const supabase = await createClient();
    const { error } = await supabase.rpc("save_role", {
      p_organization_id: org.id,
      // null creates a role (the generated type doesn't express nullable arguments).
      p_role_id: (ctx.roleId ? uuid.parse(ctx.roleId) : null) as string,
      p_name: data.name,
      p_description: data.description,
      p_permissions: data.permissions,
    });
    if (error) throw dbError(error, "A role with that name already exists.");
    expireRoles(org.id);
    return { ok: true, message: "Role saved." };
  });
}

export async function deleteRole(ctx: { orgSlug: string; roleId: string }): Promise<ActionResult> {
  return runAction(async () => {
    const org = await requirePermission(ctx.orgSlug, "roles.manage");
    const supabase = await createClient();
    const { error } = await supabase.rpc("delete_role", { p_role_id: uuid.parse(ctx.roleId) });
    if (error) throw dbError(error);
    expireRoles(org.id);
    return { ok: true, message: "Role deleted." };
  });
}

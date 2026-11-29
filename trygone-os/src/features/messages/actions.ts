"use server";

import { z } from "zod";
import { getUserId, requirePermission } from "@/lib/auth/dal";
import { ActionError, dbError, runAction } from "@/lib/action";
import type { ActionResult } from "@/lib/action-result";
import type { FormValues } from "@/lib/form-values";
import { createClient } from "@/lib/supabase/server";

const uuid = z.uuid();
type Href = { href: string };

const slugify = (name: string) =>
  name.toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^[-_]+|[-_]+$/g, "").slice(0, 80);

async function signedInUser() {
  const user = await getUserId();
  if (!user) throw new ActionError("Sign in again.");
  return user;
}

export async function createChannel(ctx: { orgSlug: string }, values: FormValues): Promise<ActionResult<Href>> {
  return runAction(async () => {
    const data = z
      .object({
        name: z.string().trim().min(2, "Use at least 2 characters.").max(80),
        topic: z.string().trim().max(250),
        isPrivate: z.string(),
      })
      .parse(values);
    const org = await requirePermission(ctx.orgSlug, "channels.create");
    const slug = slugify(data.name);
    if (!slug) throw new ActionError("Use letters or numbers in the channel name.");
    const [user, supabase] = await Promise.all([signedInUser(), createClient()]);
    const { data: channel, error } = await supabase
      .from("conversations")
      .insert({
        organization_id: org.id,
        kind: "channel",
        name: data.name,
        slug,
        topic: data.topic || null,
        is_private: data.isPrivate === "on",
        created_by: user.id,
      })
      .select("id")
      .single();
    if (error) throw dbError(error, "A channel with that name already exists.");
    return { ok: true, message: "Channel created.", data: { href: `/o/${org.slug}/messages/${channel.id}` } };
  });
}

export async function createGroup(ctx: { orgSlug: string }, values: FormValues): Promise<ActionResult<Href>> {
  return runAction(async () => {
    const data = z
      .object({
        name: z.string().trim().min(2, "Name the group.").max(80),
        userIds: z.array(uuid).min(1, "Choose at least one person.").max(50),
      })
      .parse(values);
    const org = await requirePermission(ctx.orgSlug, null);
    if (!org.membershipId) throw new ActionError("Join the organization to start conversations.");
    const [user, supabase] = await Promise.all([signedInUser(), createClient()]);
    const { data: group, error } = await supabase
      .from("conversations")
      .insert({ organization_id: org.id, kind: "group", name: data.name, created_by: user.id })
      .select("id")
      .single();
    if (error) throw dbError(error);
    const { error: memberError } = await supabase.from("conversation_members").insert(
      data.userIds
        .filter((id) => id !== user.id)
        .map((userId) => ({ conversation_id: group.id, organization_id: org.id, user_id: userId })),
    );
    if (memberError) throw dbError(memberError);
    return { ok: true, data: { href: `/o/${org.slug}/messages/${group.id}` } };
  });
}

export async function startDirectMessage(ctx: { orgSlug: string }, values: FormValues): Promise<ActionResult<Href>> {
  return runAction(async () => {
    const { userId } = z.object({ userId: uuid }).parse(values);
    const org = await requirePermission(ctx.orgSlug, null);
    if (!org.membershipId) throw new ActionError("Join the organization to send direct messages.");
    const supabase = await createClient();
    const { data: id, error } = await supabase.rpc("get_or_create_direct_conversation", {
      p_organization_id: org.id,
      p_other_user_id: userId,
    });
    if (error) throw dbError(error);
    return { ok: true, data: { href: `/o/${org.slug}/messages/${id}` } };
  });
}

export async function joinChannel(ctx: { organizationId: string; conversationId: string }): Promise<ActionResult> {
  return runAction(async () => {
    const data = z.object({ organizationId: uuid, conversationId: uuid }).parse(ctx);
    const [user, supabase] = await Promise.all([signedInUser(), createClient()]);
    const { error } = await supabase
      .from("conversation_members")
      .insert({ conversation_id: data.conversationId, organization_id: data.organizationId, user_id: user.id });
    if (error && error.code !== "23505") throw dbError(error);
    return { ok: true, message: "Joined." };
  });
}

export async function leaveConversation(ctx: { orgSlug: string; conversationId: string }): Promise<ActionResult> {
  return runAction(async () => {
    const data = z.object({ orgSlug: z.string(), conversationId: uuid }).parse(ctx);
    const [user, supabase] = await Promise.all([signedInUser(), createClient()]);
    const { data: rows, error } = await supabase
      .from("conversation_members")
      .delete()
      .eq("conversation_id", data.conversationId)
      .eq("user_id", user.id)
      .select("user_id");
    if (error) throw dbError(error);
    if (!rows.length) throw new ActionError("You're not in this conversation.");
    return { ok: true, message: "You left the conversation." };
  });
}

export async function addPeopleToConversation(
  ctx: { organizationId: string; conversationId: string },
  values: FormValues,
): Promise<ActionResult> {
  return runAction(async () => {
    const data = z
      .object({
        organizationId: uuid,
        conversationId: uuid,
        userIds: z.array(uuid).min(1, "Choose at least one person.").max(50),
      })
      .parse({ ...ctx, ...values });
    const supabase = await createClient();
    const { error } = await supabase.from("conversation_members").insert(
      data.userIds.map((userId) => ({
        conversation_id: data.conversationId,
        organization_id: data.organizationId,
        user_id: userId,
      })),
    );
    if (error) throw dbError(error, "Someone you chose is already here.");
    return { ok: true, message: "Added." };
  });
}

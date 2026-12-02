"use server";

import { z } from "zod";
import { requirePermission } from "@/lib/auth/dal";
import { ActionError, dbError, runAction } from "@/lib/action";
import type { ActionResult } from "@/lib/action-result";
import type { FormValues } from "@/lib/form-values";
import { createClient } from "@/lib/supabase/server";
import type { Json } from "@/types/database.types";
import { APPLICATION_STATUSES, isListingKind, KIND_CONFIG, type ListingKind } from "./kinds";
import { removeResume } from "./resumes";
import { parseListingFacts, slugify, SLUG_PATTERN } from "./validate";

// Row policies and triggers in Postgres are the authorization; requirePermission
// only fails early with a clear message.

const uuid = z.uuid();
const text = (v: FormValues[string] | undefined) => (typeof v === "string" ? v.trim() : "");
const first = (errors: Record<string, string>) => Object.values(errors)[0] ?? "Check the form and try again.";

// ---------------------------------------------------------------------------
// Listings
// ---------------------------------------------------------------------------
export async function saveListing(
  ctx: { orgSlug: string; id?: string; kind?: string },
  values: FormValues,
): Promise<ActionResult<{ href: string }>> {
  return runAction(async () => {
    const org = await requirePermission(ctx.orgSlug, "opportunities.manage");
    const supabase = await createClient();

    // The kind is fixed once a listing exists.
    let kind: ListingKind;
    if (ctx.id) {
      const { data } = await supabase.from("listings").select("kind").eq("id", uuid.parse(ctx.id)).eq("organization_id", org.id).maybeSingle();
      if (!data || !isListingKind(data.kind)) throw new ActionError("That listing no longer exists.");
      kind = data.kind;
    } else {
      if (!isListingKind(ctx.kind)) throw new ActionError("Choose what you are creating.");
      kind = ctx.kind;
    }

    const title = text(values.title);
    const summary = text(values.summary);
    if (title.length < 2 || title.length > 160) throw new ActionError("Give it a title of 2 to 160 characters.");
    if (!summary) throw new ActionError("Write a short summary.");
    if (summary.length > 2000) throw new ActionError("Keep the summary under 2000 characters.");
    const slug = text(values.slug) || slugify(title);
    if (!SLUG_PATTERN.test(slug)) throw new ActionError("The address can use lowercase letters, numbers and hyphens, 3 to 80 characters.");
    const status = text(values.status) || "draft";
    if (!["draft", "published", "archived"].includes(status)) throw new ActionError("Choose a status.");
    const availability = text(values.availability) || "open";
    if (!["open", "opening_soon", "closed"].includes(availability)) throw new ActionError("Choose the availability.");

    const facts = parseListingFacts(kind, values);
    if (!facts.ok) throw new ActionError(first(facts.errors));
    const { columns, details } = facts.data;
    if (kind === "workshop" && status === "published" && !columns.starts_on) throw new ActionError("A published workshop needs a date.");

    const row = {
      title,
      slug,
      summary,
      status,
      availability,
      department: columns.department as string | null,
      employment_type: columns.employment_type as string | null,
      arrangement: columns.arrangement as string | null,
      location: columns.location as string | null,
      duration: columns.duration as string | null,
      commitment: columns.commitment as string | null,
      requirements_short: columns.requirements_short as string | null,
      responsibilities: columns.responsibilities as string[],
      requirements: columns.requirements as string[],
      nice_to_have: columns.nice_to_have as string[],
      outcomes: columns.outcomes as string[],
      starts_on: columns.starts_on as string | null,
      apply_by: columns.apply_by as string | null,
      seats: columns.seats as number | null,
      details: details as Json,
    };

    if (ctx.id) {
      const { error } = await supabase.from("listings").update(row).eq("id", ctx.id).eq("organization_id", org.id);
      if (error) throw dbError(error, "Another listing already uses that address.");
      return { ok: true, message: "Saved.", data: { href: `/o/${org.slug}/opportunities/${ctx.id}` } };
    }
    const { data, error } = await supabase.from("listings").insert({ ...row, kind, organization_id: org.id }).select("id").single();
    if (error) throw dbError(error, "Another listing already uses that address.");
    return {
      ok: true,
      message: `${KIND_CONFIG[kind].label} created.`,
      data: { href: `/o/${org.slug}/opportunities/${data.id}` },
    };
  });
}

export async function setListingStatus(
  ctx: { orgSlug: string; id: string },
  status: "draft" | "published" | "archived",
): Promise<ActionResult> {
  return runAction(async () => {
    const org = await requirePermission(ctx.orgSlug, "opportunities.manage");
    const supabase = await createClient();
    const { error } = await supabase
      .from("listings")
      .update({ status: z.enum(["draft", "published", "archived"]).parse(status) })
      .eq("id", uuid.parse(ctx.id))
      .eq("organization_id", org.id);
    if (error) {
      if (error.code === "23514") throw new ActionError("A workshop needs a date before it can be published.");
      throw dbError(error);
    }
    return {
      ok: true,
      message: status === "published" ? "Published. It is now available through the API." : status === "archived" ? "Archived." : "Moved back to draft.",
    };
  });
}

export async function setAvailability(
  ctx: { orgSlug: string; id: string },
  availability: "open" | "opening_soon" | "closed",
): Promise<ActionResult> {
  return runAction(async () => {
    const org = await requirePermission(ctx.orgSlug, "opportunities.manage");
    const supabase = await createClient();
    const { error } = await supabase
      .from("listings")
      .update({ availability: z.enum(["open", "opening_soon", "closed"]).parse(availability) })
      .eq("id", uuid.parse(ctx.id))
      .eq("organization_id", org.id);
    if (error) throw dbError(error);
    return { ok: true, message: "Updated." };
  });
}

export async function deleteListing(ctx: { orgSlug: string; id: string }): Promise<ActionResult<{ href: string }>> {
  return runAction(async () => {
    const org = await requirePermission(ctx.orgSlug, "opportunities.manage");
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("listings")
      .delete()
      .eq("id", uuid.parse(ctx.id))
      .eq("organization_id", org.id)
      .select("id");
    if (error) throw dbError(error);
    if (!data?.length) throw new ActionError("A listing that has applications can't be deleted. Archive it instead.");
    return { ok: true, message: "Deleted.", data: { href: `/o/${org.slug}/opportunities` } };
  });
}

// ---------------------------------------------------------------------------
// Applications
// ---------------------------------------------------------------------------
export async function setApplicationStatus(ctx: { orgSlug: string; id: string }, status: string): Promise<ActionResult> {
  return runAction(async () => {
    const org = await requirePermission(ctx.orgSlug, "opportunities.applications");
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("listing_applications")
      .update({ status: z.enum(APPLICATION_STATUSES).parse(status) })
      .eq("id", uuid.parse(ctx.id))
      .eq("organization_id", org.id)
      .select("id");
    if (error) throw dbError(error);
    if (!data?.length) throw new ActionError("That application no longer exists.");
    return { ok: true, message: "Status updated." };
  });
}

export async function saveApplicationNotes(ctx: { orgSlug: string; id: string }, values: FormValues): Promise<ActionResult> {
  return runAction(async () => {
    const org = await requirePermission(ctx.orgSlug, "opportunities.applications");
    const notes = text(values.notes);
    if (notes.length > 4000) throw new ActionError("Keep notes under 4000 characters.");
    const supabase = await createClient();
    const { error } = await supabase
      .from("listing_applications")
      .update({ notes: notes || null })
      .eq("id", uuid.parse(ctx.id))
      .eq("organization_id", org.id);
    if (error) throw dbError(error);
    return { ok: true, message: "Notes saved." };
  });
}

export async function deleteApplication(ctx: { orgSlug: string; id: string }): Promise<ActionResult<{ href: string }>> {
  return runAction(async () => {
    const org = await requirePermission(ctx.orgSlug, "opportunities.applications");
    const supabase = await createClient();
    const { data: application } = await supabase
      .from("listing_applications")
      .select("id, resume_file_id")
      .eq("id", uuid.parse(ctx.id))
      .eq("organization_id", org.id)
      .maybeSingle();
    if (!application) throw new ActionError("That application no longer exists.");
    // The CV goes first: a file nobody can find again is worse than a row without one.
    if (application.resume_file_id) {
      try {
        await removeResume(application.resume_file_id);
      } catch (e) {
        console.error("[opportunities] couldn't remove the CV", e);
        throw new ActionError("Couldn't remove the CV from Google Drive. Nothing was deleted.");
      }
    }
    const { error } = await supabase.from("listing_applications").delete().eq("id", application.id).eq("organization_id", org.id);
    if (error) throw dbError(error);
    return { ok: true, message: "Deleted.", data: { href: `/o/${org.slug}/opportunities/applications` } };
  });
}

// ---------------------------------------------------------------------------
// API keys
// ---------------------------------------------------------------------------
export async function createApiKey(
  ctx: { orgSlug: string },
  values: FormValues,
): Promise<ActionResult<{ key: string; prefix: string }>> {
  return runAction(async () => {
    const org = await requirePermission(ctx.orgSlug, "api_keys.manage");
    const kind = z.enum(["publishable", "secret"]).parse(text(values.kind));
    const origins = text(values.origins)
      .split(/[\s,]+/)
      .filter(Boolean);
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("create_api_key", {
      p_organization_id: org.id,
      p_name: text(values.name),
      p_kind: kind,
      p_origins: origins,
    });
    if (error) throw dbError(error);
    const created = data as unknown as { key: string; prefix: string };
    return { ok: true, message: "Key created. Copy it now: it is shown only once.", data: { key: created.key, prefix: created.prefix } };
  });
}

export async function revokeApiKey(ctx: { orgSlug: string; id: string }): Promise<ActionResult> {
  return runAction(async () => {
    await requirePermission(ctx.orgSlug, "api_keys.manage");
    const supabase = await createClient();
    const { error } = await supabase.rpc("revoke_api_key", { p_key_id: uuid.parse(ctx.id) });
    if (error) throw dbError(error);
    return { ok: true, message: "Key revoked. It stops working immediately." };
  });
}

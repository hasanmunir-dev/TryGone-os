"use server";

import { after } from "next/server";
import { redirect } from "next/navigation";
import { updateTag } from "next/cache";
import { z } from "zod";
import { tags } from "@/lib/data/tags";
import { createClient } from "@/lib/supabase/server";
import { publicEnv } from "@/lib/env";
import { sendEmail } from "@/lib/resend/send-email";
import { safeTimeZone } from "@/features/hr/dates";
import { slugSchema } from "./slug";

export type CreateOrganizationState = {
  error?: string;
  fieldErrors?: Record<string, string[] | undefined>;
  values?: { name?: string; slug?: string; fullName?: string };
};

const schema = z.object({
  name: z.string().trim().min(2, "Use at least 2 characters").max(120, "Use at most 120 characters"),
  slug: slugSchema,
  fullName: z.string().trim().max(120).optional(),
  timezone: z.string().max(64).optional(),
});

/**
 * Privileged multi-row operation → Postgres RPC (atomic: org, settings,
 * default roles, owner membership), called with the user's session.
 * The confirmation email is sent after the response (never blocks).
 */
export async function createOrganization(
  _: CreateOrganizationState,
  formData: FormData,
): Promise<CreateOrganizationState> {
  const raw = {
    name: String(formData.get("name") ?? ""),
    slug: String(formData.get("slug") ?? "").toLowerCase(),
    fullName: formData.get("fullName") ? String(formData.get("fullName")) : undefined,
    timezone: formData.get("timezone") ? String(formData.get("timezone")) : undefined,
  };
  const parsed = schema.safeParse(raw);
  if (!parsed.success) return { fieldErrors: z.flattenError(parsed.error).fieldErrors, values: raw };

  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub;
  const email = claims?.claims?.email as string | undefined;
  if (!userId) redirect("/login?next=/onboarding");

  // Direct, RLS-guarded write: users may update their own profile.
  if (parsed.data.fullName) {
    await supabase.from("profiles").update({ full_name: parsed.data.fullName }).eq("id", userId);
  }

  const { data: org, error } = await supabase.rpc("create_organization", {
    p_name: parsed.data.name,
    p_slug: parsed.data.slug,
  });

  if (error || !org) {
    if (error?.code === "23505") {
      return { fieldErrors: { slug: ["That address is taken. Try another."] }, values: raw };
    }
    if (error?.message?.toLowerCase().includes("rate limit")) {
      return { error: "You've created several organizations recently. Try again later.", values: raw };
    }
    if (error?.code === "23514") {
      return { fieldErrors: { slug: ["Use lowercase letters, numbers and hyphens."] }, values: raw };
    }
    if (error?.code === "42501") return { error: error.message, values: raw };
    console.error("[createOrganization]", error?.code, error?.message);
    return { error: "We couldn't create the organization. Try again.", values: raw };
  }

  // Reminders and attendance use the organization's day, so start with the creator's zone.
  await supabase
    .from("organization_settings")
    .update({ timezone: safeTimeZone(parsed.data.timezone) })
    .eq("organization_id", org.id);

  await supabase
    .from("profiles")
    .update({ onboarded_at: new Date().toISOString() })
    .eq("id", userId)
    .is("onboarded_at", null);

  // The new membership must show up in the switcher immediately.
  updateTag(tags.userOrgs(userId));
  if (parsed.data.fullName) updateTag(tags.userProfile(userId));

  if (email) {
    const recipientName = parsed.data.fullName ?? null;
    after(async () => {
      const result = await sendEmail(
        "ORGANIZATION_CREATED",
        email,
        {
          recipient_name: recipientName,
          organization_name: org.name,
          workspace_url: `${publicEnv.appUrl}/o/${org.slug}`,
        },
        { userId, organizationId: org.id, idempotencyKey: `org-created:${org.id}` },
      );
      if (result.status === "failed") console.error("[createOrganization] email failed", result.error);
    });
  }

  redirect(`/o/${org.slug}`);
}

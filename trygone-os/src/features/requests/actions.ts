"use server";

import { after } from "next/server";
import { z } from "zod";
import { publicEnv } from "@/lib/env";
import { sendEmail } from "@/lib/resend/send-email";
import { createAdminClient } from "@/lib/supabase/admin";
import { TEAM_SIZES } from "./meta";

export type RequestFormState = {
  sent?: boolean;
  error?: string;
  fieldErrors?: Record<string, string[] | undefined>;
  values?: Record<string, string>;
};

const schema = z.object({
  organizationName: z.string().trim().min(2, "Enter your organization's name.").max(120),
  contactName: z.string().trim().min(2, "Enter your name.").max(120),
  email: z.email("Enter a valid email address.").max(200),
  phone: z.string().trim().max(40, "That phone number is too long."),
  website: z.string().trim().max(200, "That address is too long."),
  teamSize: z.union([z.literal(""), z.enum(TEAM_SIZES)]),
  message: z.string().trim().max(2000, "Keep it under 2,000 characters."),
});

async function tellSuperAdmins(organizationName: string, contactName: string, email: string) {
  const db = createAdminClient();
  const { data: admins } = await db.from("platform_admins").select("user_id");
  const { data: profiles } = await db
    .from("profiles")
    .select("email")
    .in("id", (admins ?? []).map((a) => a.user_id));
  for (const admin of profiles ?? []) {
    await sendEmail("SYSTEM_NOTICE", admin.email, {
      subject: `New access request: ${organizationName}`,
      heading: "An organization asked for TryGone OS",
      message: `${contactName} (${email}) requested access for ${organizationName}.`,
      action_label: "Review the request",
      action_url: `${publicEnv.appUrl}/admin/requests`,
    });
  }
}

/** The public request form. Anyone can call this, so it is rate limited in the database. */
export async function submitAccessRequest(_: RequestFormState, formData: FormData): Promise<RequestFormState> {
  const text = (name: string) => String(formData.get(name) ?? "");
  const values = {
    organizationName: text("organizationName"),
    contactName: text("contactName"),
    email: text("email"),
    phone: text("phone"),
    website: text("website"),
    teamSize: text("teamSize"),
    message: text("message"),
  };
  // A field people can't see: only automated form fillers complete it.
  if (text("company_url")) return { sent: true };

  const parsed = schema.safeParse(values);
  if (!parsed.success) return { fieldErrors: z.flattenError(parsed.error).fieldErrors, values };
  const data = parsed.data;

  const { data: id, error } = await createAdminClient().rpc("submit_access_request", {
    p_organization_name: data.organizationName,
    p_contact_name: data.contactName,
    p_email: data.email,
    p_phone: data.phone,
    p_website: data.website,
    p_team_size: data.teamSize,
    p_message: data.message,
  });
  if (error) {
    if (/rate limit/i.test(error.message)) {
      return { error: "We're receiving a lot of requests. Please try again in an hour.", values };
    }
    console.error("[access request]", error.code, error.message);
    return { error: "We couldn't send your request. Please email info@trygone.com.", values };
  }
  // A null id means this address already has a request waiting. The visitor sees
  // the same answer either way.
  if (id) after(() => tellSuperAdmins(data.organizationName, data.contactName, data.email));
  return { sent: true };
}

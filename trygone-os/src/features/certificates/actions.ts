"use server";

import { z } from "zod";
import { PermissionError, getInternalOrganization, requirePermission } from "@/lib/auth/dal";
import { ActionError, dbError, runAction } from "@/lib/action";
import type { ActionResult } from "@/lib/action-result";
import type { FormValues } from "@/lib/form-values";
import { can } from "@/lib/permissions/keys";
import { createClient } from "@/lib/supabase/server";
import { driveConfigured } from "./drive";
import { FIELDS, MAX_NAME, type FieldKey } from "./fields";
import { DOCUMENT_TYPES, documentTypeOr, SECTIONS, sectionOf, type SectionKey } from "./sections";
import { readLetter } from "./letter-model";
import { BUILTIN_LETTERS } from "./letter-starters";
import { MAX_LENGTH, parseVariables, type TemplateVariable } from "./template-model";

// Issuing needs certificates.issue, or hr.manage for letters. The database
// checks it again, fixes the ID and refuses later edits.

const uuid = z.uuid();
const section = z.enum(["certificates", "letters"]);

const wording = z.object(
  Object.fromEntries(
    FIELDS.map((f) => {
      const text = z.string().trim().max(f.max, `${f.label} is too long.`);
      return [f.key, f.required ? text.min(1, `${f.label} is needed.`) : text];
    }),
  ) as Record<FieldKey, z.ZodString>,
);

/** The values an uploaded template asks for, and nothing else. */
function templateValues(variables: TemplateVariable[]) {
  return z.object(
    Object.fromEntries(
      variables.flatMap((v) => {
        if (v.type === "image") return [];
        const text = z.string().trim().max(MAX_LENGTH[v.type], `${v.label} is too long.`);
        return [[v.key, v.required ? text.min(1, `${v.label} is needed.`) : text.default("")]];
      }),
    ),
  );
}

/** A letter's blocks can be changed while generating, and so can what they ask for. */
const letterValues = z
  .record(z.string().regex(/^[a-z][a-z0-9_]{0,39}$/), z.string().trim().max(MAX_LENGTH.long_text, "A value is too long."))
  .refine((values) => Object.keys(values).length <= 120, "The letter asks for too many values.");

const draft = z.object({
  userId: uuid.nullable(),
  templateId: uuid,
  recipientName: z.string().trim().min(2, "Enter the recipient's name.").max(MAX_NAME),
  /** For a letter to someone without an account, so it can reach them when they join. */
  recipientEmail: z.union([z.literal(""), z.email("Check the recipient's email address.").max(320)]).optional(),
  values: z.record(z.string(), z.string()),
});

/**
 * Record a certificate or letter and get its ID. It stays unpublished until the image is
 * uploaded (api/certificates/upload).
 */
export async function createCertificate(
  ctx: { orgSlug: string },
  input: {
    userId: string | null;
    templateId: string;
    recipientName: string;
    recipientEmail?: string;
    values: Record<string, string>;
  },
): Promise<ActionResult<{ id: string; code: string }>> {
  return runAction(async () => {
    const data = draft.parse(input);
    const org = await getInternalOrganization(ctx.orgSlug);
    if (!driveConfigured()) throw new ActionError("Google Drive isn't set up yet, so nothing can be saved.");
    const supabase = await createClient();
    // Limited to this organization: nobody else's design can be used.
    const { data: template, error: templateError } = await supabase
      .from("certificate_templates")
      .select("id, name, kind, document_type, builtin_key, variables, html")
      .eq("id", data.templateId)
      .eq("organization_id", org.id)
      .is("archived_at", null)
      .maybeSingle();
    if (templateError) throw dbError(templateError);
    if (!template) throw new ActionError("That template is no longer available.");
    const type = documentTypeOr(template.document_type);
    if (!can(org, sectionOf(type).issue)) throw new PermissionError(sectionOf(type).issue);
    if (type === "certificate" && !data.userId) throw new ActionError("Certificates are for members of the organization.");

    let title: string;
    let metadata: Record<string, string>;
    if (template.builtin_key === "trygone-editorial") {
      metadata = wording.parse(data.values);
      title = metadata.heading;
    } else {
      const builtin = Boolean(BUILTIN_LETTERS[template.builtin_key ?? ""]);
      const letter = type !== "certificate" && (builtin || readLetter(template.html ?? ""));
      const values = (
        letter ? letterValues.parse(data.values) : templateValues(parseVariables(template.variables)).parse(data.values)
      ) as Record<string, string>;
      title = builtin ? DOCUMENT_TYPES[type] : template.name;
      // The names verification and the lists look for.
      const program = (type === "certificate" ? values.program_name : values.position) ?? "";
      metadata = { ...values, programName: program, date: values.date ?? "" };
    }

    const { data: row, error } = await supabase
      .from("certificates")
      .insert({
        organization_id: org.id,
        user_id: data.userId,
        template_id: template.id,
        title,
        recipient_name: data.recipientName,
        ...(data.recipientEmail && !data.userId ? { recipient_email: data.recipientEmail.toLowerCase() } : {}),
        metadata,
        // Replaced by the database with the real ID.
        verification_code: "",
      })
      .select("id, verification_code")
      .single();
    if (error) throw dbError(error);
    return { ok: true, data: { id: row.id, code: row.verification_code } };
  });
}

/** Give a letter issued to someone without an account to the member they now are. */
export async function linkLetter(ctx: { orgSlug: string; id: string }, values: FormValues): Promise<ActionResult> {
  return runAction(async () => {
    const { userId } = z.object({ userId: z.uuid("Choose a member.") }).parse(values);
    await requirePermission(ctx.orgSlug, SECTIONS.letters.issue);
    const supabase = await createClient();
    // The database checks the permission again, and that the member is in the letter's organization.
    const { error } = await supabase.rpc("link_letter", { p_certificate_id: uuid.parse(ctx.id), p_user_id: userId });
    if (error) throw dbError(error);
    return { ok: true, message: "Linked." };
  });
}

/** Remove a certificate or letter whose file never reached Drive. */
export async function discardCertificate(ctx: { orgSlug: string; id: string; section: SectionKey }): Promise<ActionResult> {
  return runAction(async () => {
    const org = await requirePermission(ctx.orgSlug, SECTIONS[section.parse(ctx.section)].issue);
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("certificates")
      .delete()
      .eq("id", uuid.parse(ctx.id))
      .eq("organization_id", org.id)
      .is("drive_file_id", null)
      .select("id");
    if (error) throw dbError(error);
    if (!data.length) throw new ActionError("It was already published or removed.");
    return { ok: true, message: "Removed." };
  });
}

/** Take a template out of use. What was already issued from it stays valid. */
export async function removeTemplate(ctx: { orgSlug: string; id: string; section: SectionKey }): Promise<ActionResult> {
  return runAction(async () => {
    const org = await getInternalOrganization(ctx.orgSlug);
    const { manageTemplates } = SECTIONS[section.parse(ctx.section)];
    if (!manageTemplates.some((p) => can(org, p))) throw new PermissionError(manageTemplates[0]);
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("certificate_templates")
      .update({ archived_at: new Date().toISOString() })
      .eq("id", uuid.parse(ctx.id))
      .eq("organization_id", org.id)
      .eq("kind", "html")
      .select("id");
    if (error) throw dbError(error);
    if (!data.length) throw new ActionError("That template was already removed.");
    return { ok: true, message: "Template removed." };
  });
}

export async function revokeCertificate(
  ctx: { orgSlug: string; id: string; section: SectionKey },
  values: FormValues,
): Promise<ActionResult> {
  return runAction(async () => {
    const { reason } = z.object({ reason: z.string().trim().min(3, "Say why it is revoked.").max(300) }).parse(values);
    const org = await requirePermission(ctx.orgSlug, SECTIONS[section.parse(ctx.section)].issue);
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("certificates")
      .update({ revoked_at: new Date().toISOString(), revoked_reason: reason })
      .eq("id", uuid.parse(ctx.id))
      .eq("organization_id", org.id)
      .is("revoked_at", null)
      .select("id");
    if (error) throw dbError(error);
    if (!data.length) throw new ActionError("It was already revoked.");
    return { ok: true, message: "Revoked." };
  });
}

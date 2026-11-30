"use server";

import { z } from "zod";
import { requirePermission } from "@/lib/auth/dal";
import { ActionError, dbError, runAction } from "@/lib/action";
import type { ActionResult } from "@/lib/action-result";
import type { FormValues } from "@/lib/form-values";
import { createClient } from "@/lib/supabase/server";
import { driveConfigured } from "./drive";
import { FIELDS, MAX_NAME, type FieldKey } from "./fields";
import { MAX_LENGTH, parseVariables, type TemplateVariable } from "./template-model";

// Issuing needs certificates.issue. The database checks it again, fixes the
// certificate ID and refuses later edits.

const uuid = z.uuid();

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

const draft = z.object({
  userId: uuid,
  templateId: uuid,
  recipientName: z.string().trim().min(2, "Enter the recipient's name.").max(MAX_NAME),
  values: z.record(z.string(), z.string()),
});

/**
 * Record a certificate and get its ID. It stays unpublished until the image is
 * uploaded (api/certificates/upload).
 */
export async function createCertificate(
  ctx: { orgSlug: string },
  input: { userId: string; templateId: string; recipientName: string; values: Record<string, string> },
): Promise<ActionResult<{ id: string; code: string }>> {
  return runAction(async () => {
    const data = draft.parse(input);
    const org = await requirePermission(ctx.orgSlug, "certificates.issue");
    if (!driveConfigured()) throw new ActionError("Google Drive isn't set up yet, so certificates can't be saved.");
    const supabase = await createClient();
    // Limited to this organization: nobody else's design can be used.
    const { data: template, error: templateError } = await supabase
      .from("certificate_templates")
      .select("id, name, kind, variables")
      .eq("id", data.templateId)
      .eq("organization_id", org.id)
      .is("archived_at", null)
      .maybeSingle();
    if (templateError) throw dbError(templateError);
    if (!template) throw new ActionError("That template is no longer available.");

    let title: string;
    let metadata: Record<string, string>;
    if (template.kind === "builtin") {
      metadata = wording.parse(data.values);
      title = metadata.heading;
    } else {
      const values = templateValues(parseVariables(template.variables)).parse(data.values) as Record<string, string>;
      title = template.name;
      // The names verification and the lists look for.
      metadata = { ...values, programName: values.program_name ?? "", date: values.date ?? "" };
    }

    const { data: row, error } = await supabase
      .from("certificates")
      .insert({
        organization_id: org.id,
        user_id: data.userId,
        template_id: template.id,
        title,
        recipient_name: data.recipientName,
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

/** Remove a certificate whose image never reached Drive. */
export async function discardCertificate(ctx: { orgSlug: string; id: string }): Promise<ActionResult> {
  return runAction(async () => {
    const org = await requirePermission(ctx.orgSlug, "certificates.issue");
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("certificates")
      .delete()
      .eq("id", uuid.parse(ctx.id))
      .eq("organization_id", org.id)
      .is("drive_file_id", null)
      .select("id");
    if (error) throw dbError(error);
    if (!data.length) throw new ActionError("That certificate was already published or removed.");
    return { ok: true, message: "Removed." };
  });
}

/** Take a template out of use. Certificates already issued from it stay valid. */
export async function removeTemplate(ctx: { orgSlug: string; id: string }): Promise<ActionResult> {
  return runAction(async () => {
    const org = await requirePermission(ctx.orgSlug, "org.manage");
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
  ctx: { orgSlug: string; id: string },
  values: FormValues,
): Promise<ActionResult> {
  return runAction(async () => {
    const { reason } = z.object({ reason: z.string().trim().min(3, "Say why it is revoked.").max(300) }).parse(values);
    const org = await requirePermission(ctx.orgSlug, "certificates.issue");
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("certificates")
      .update({ revoked_at: new Date().toISOString(), revoked_reason: reason })
      .eq("id", uuid.parse(ctx.id))
      .eq("organization_id", org.id)
      .is("revoked_at", null)
      .select("id");
    if (error) throw dbError(error);
    if (!data.length) throw new ActionError("That certificate was already revoked.");
    return { ok: true, message: "Certificate revoked." };
  });
}

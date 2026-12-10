// Saving a block letter as an organization's template, from the browser,
// directly under row policies.

import { createClient } from "@/lib/supabase/client";
import { writeLetter, type LetterDocument } from "../letter-model";
import type { DocumentType } from "../sections";
import type { PageSize } from "../template-model";

/** Returns what went wrong, or nothing. */
export async function saveLetterTemplate(template: {
  /** The template being changed; none when adding. */
  id?: string;
  organizationId: string;
  documentType: DocumentType;
  name: string;
  pageSize: PageSize;
  letter: LetterDocument;
}): Promise<string | null> {
  const written = writeLetter(template.letter);
  if ("error" in written) return written.error;
  const supabase = createClient();
  // The values it asks for are read from its blocks.
  const row = { name: template.name.trim(), page_size: template.pageSize, html: written.html, variables: [] };
  const { data, error } = template.id
    ? await supabase.from("certificate_templates").update(row).eq("id", template.id).select("id")
    : await supabase
        .from("certificate_templates")
        .insert({ ...row, organization_id: template.organizationId, document_type: template.documentType })
        .select("id");
  if (!error && data?.length) return null;
  return error?.code === "23505"
    ? "A template with that name already exists."
    : "Couldn't save the template. Check that you're allowed to manage templates.";
}

import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { TemplateData } from "./designs";
import { readLetter } from "./letter-model";
import { BUILTIN_LETTERS } from "./letter-starters";
import { documentTypeOr, type DocumentType } from "./sections";
import { pageSizeOr, parseVariables } from "./template-model";

// Read with the signed-in user's client: RLS returns an organization's
// templates to its own issuers, HR and managers only.

export type TemplateSummary = Omit<TemplateData, "html" | "letter">;

const COLUMNS = "id, name, kind, document_type, builtin_key, page_size, variables";

type Row = {
  id: string;
  name: string;
  kind: string;
  document_type: string;
  builtin_key: string | null;
  page_size: string;
  variables: unknown;
};

const toSummary = (row: Row): TemplateSummary => ({
  id: row.id,
  name: row.name,
  kind: row.kind === "builtin" ? "builtin" : "html",
  documentType: documentTypeOr(row.document_type),
  builtinKey: row.builtin_key,
  pageSize: pageSizeOr(row.page_size),
  variables: parseVariables(row.variables),
});

export async function getTemplates(orgId: string, types: DocumentType[]): Promise<TemplateSummary[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("certificate_templates")
    .select(COLUMNS)
    .eq("organization_id", orgId)
    .in("document_type", types)
    .is("archived_at", null)
    .order("created_at")
    .order("name");
  if (error) throw new Error(error.message);
  return (data ?? []).map(toSummary);
}

export async function getTemplate(orgId: string, id: string): Promise<TemplateData | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("certificate_templates")
    .select(`${COLUMNS}, html`)
    .eq("organization_id", orgId)
    .eq("id", id)
    .is("archived_at", null)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return null;
  const html = data.html ?? "";
  return { ...toSummary(data), html, letter: BUILTIN_LETTERS[data.builtin_key ?? ""] ?? readLetter(html) };
}

import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { TemplateData } from "./designs";
import { pageSizeOr, parseVariables } from "./template-model";

// Read with the signed-in user's client: RLS returns an organization's
// templates to its own issuers and managers only.

export type TemplateSummary = Omit<TemplateData, "html">;

const COLUMNS = "id, name, kind, page_size, variables";

type Row = { id: string; name: string; kind: string; page_size: string; variables: unknown };

const toSummary = (row: Row): TemplateSummary => ({
  id: row.id,
  name: row.name,
  kind: row.kind === "builtin" ? "builtin" : "html",
  pageSize: pageSizeOr(row.page_size),
  variables: parseVariables(row.variables),
});

export async function getTemplates(orgId: string): Promise<TemplateSummary[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("certificate_templates")
    .select(COLUMNS)
    .eq("organization_id", orgId)
    .is("archived_at", null)
    .order("created_at");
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
  return data ? { ...toSummary(data), html: data.html ?? "" } : null;
}

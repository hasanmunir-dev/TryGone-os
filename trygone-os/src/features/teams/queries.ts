import "server-only";
import { createClient } from "@/lib/supabase/server";

function must<T>(result: { data: T; error: { message: string } | null }): T {
  if (result.error) throw new Error(result.error.message);
  return result.data;
}

export async function getDepartments(orgId: string) {
  const supabase = await createClient();
  return (
    must(
      await supabase
        .from("departments")
        .select("id, name, description, head_user_id")
        .eq("organization_id", orgId)
        .is("archived_at", null)
        .order("name"),
    ) ?? []
  );
}

/** Teams the current user may see (private teams only for their members and team managers). */
export async function getTeams(orgId: string) {
  const supabase = await createClient();
  return (
    must(
      await supabase
        .from("teams")
        .select("id, name, description, is_private, department_id, team_members(user_id, role)")
        .eq("organization_id", orgId)
        .is("archived_at", null)
        .order("name"),
    ) ?? []
  );
}

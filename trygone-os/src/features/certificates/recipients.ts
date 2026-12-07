import "server-only";
import { getDirectory } from "@/features/members/directory";
import { createClient } from "@/lib/supabase/server";
import type { Recipient } from "./components/generator";

/** Certificates go to current members. */
export async function certificateRecipients(orgId: string): Promise<Recipient[]> {
  const directory = await getDirectory(orgId);
  return directory.flatMap((p) =>
    !p.isExternal && p.memberNumber !== null
      ? [{ userId: p.userId, name: p.name, email: p.email, roles: p.roles, memberNumber: p.memberNumber }]
      : [],
  );
}

const written = (date: string | null) =>
  date
    ? new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(
        new Date(`${date}T00:00:00Z`),
      )
    : "";

/**
 * Letters also go to people who have left, and start from what HR already has
 * on record: position, department and dates.
 */
export async function letterRecipients(orgId: string): Promise<Recipient[]> {
  const supabase = await createClient();
  const [current, former, employees, interns] = await Promise.all([
    certificateRecipients(orgId),
    supabase
      .from("organization_memberships")
      .select("user_id, member_number")
      .eq("organization_id", orgId)
      .neq("status", "active")
      .not("member_number", "is", null),
    supabase
      .from("employee_profiles")
      .select("user_id, job_title, start_date, end_date, departments(name)")
      .eq("organization_id", orgId),
    supabase
      .from("intern_profiles")
      .select("user_id, start_date, end_date, departments(name)")
      .eq("organization_id", orgId),
  ]);
  for (const result of [former, employees, interns]) {
    if (result.error) throw new Error(result.error.message);
  }

  // Only those whose profile this person may still read are listed. Anyone else
  // can be typed in by name.
  const left = former.data ?? [];
  const { data: profiles, error } = left.length
    ? await supabase
        .from("profiles")
        .select("id, full_name, email")
        .in("id", left.map((m) => m.user_id))
    : { data: [], error: null };
  if (error) throw new Error(error.message);
  const byId = new Map((profiles ?? []).map((p) => [p.id, p]));
  const gone = left.flatMap((m) => {
    const profile = byId.get(m.user_id);
    return profile
      ? [{
          userId: m.user_id,
          name: profile.full_name || profile.email,
          email: profile.email,
          roles: "No longer a member",
          memberNumber: m.member_number,
        }]
      : [];
  });

  const records = new Map<string, Record<string, string>>();
  for (const row of [...(interns.data ?? []), ...(employees.data ?? [])]) {
    const known = {
      position: "job_title" in row ? String(row.job_title ?? "") : "",
      department: row.departments?.name ?? "",
      start_date: written(row.start_date),
      end_date: written(row.end_date),
    };
    // An employee record wins over an earlier internship, where it has a value.
    records.set(row.user_id, {
      ...records.get(row.user_id),
      ...Object.fromEntries(Object.entries(known).filter(([, value]) => value)),
    });
  }

  return [...current, ...gone].map((p) => ({ ...p, prefill: records.get(p.userId) }));
}

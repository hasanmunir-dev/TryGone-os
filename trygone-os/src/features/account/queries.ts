import "server-only";
import { cache } from "react";
import { dateIn, safeTimeZone } from "@/features/hr/dates";
import { getNames } from "@/features/members/directory";
import { getCurrentUser, getMyOrganizations, type MyOrganization } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { DETAIL_COLUMNS, isMissingTable } from "./meta";

// Everything the signed-in person may know about themselves. Read with their
// own client, so the row policies apply.

function must<T>(result: { data: T; error: { message: string } | null }): T {
  if (result.error) throw new Error(result.error.message);
  return result.data;
}

export const getMyProfile = cache(async () => {
  const user = await getCurrentUser();
  const supabase = await createClient();
  const [profile, details] = await Promise.all([
    supabase
      .from("profiles")
      .select("full_name, display_name, headline, bio, phone, timezone, avatar_path, email, created_at")
      .eq("id", user.id)
      .single(),
    supabase.from("profile_details").select(DETAIL_COLUMNS).eq("user_id", user.id).maybeSingle(),
  ]);
  const detailsReady = !isMissingTable(details.error);
  if (detailsReady && details.error) throw new Error(details.error.message);
  return { userId: user.id, ...must(profile)!, details: detailsReady ? details.data : null, detailsReady };
});

/** What to fill in so colleagues and HR can reach the person. */
export function missingFromProfile(profile: Awaited<ReturnType<typeof getMyProfile>>, isStaff: boolean) {
  const wanted: [string, unknown][] = [
    ["a photo", profile.avatar_path],
    ["your full name", profile.full_name],
    ["a phone number", profile.phone],
  ];
  if (isStaff && profile.detailsReady) {
    wanted.push(
      ["your date of birth", profile.details?.date_of_birth],
      ["your address", profile.details?.address],
      ["an emergency contact", profile.details?.emergency_contact_name && profile.details?.emergency_contact_phone],
    );
  }
  return { missing: wanted.filter(([, value]) => !value).map(([label]) => label), total: wanted.length };
}

/** The person's place in one organization: ID, roles, department, teams, projects. */
export const getMyPlace = cache(async (org: MyOrganization) => {
  const user = await getCurrentUser();
  const supabase = await createClient();
  const [membership, employee, intern, teams, departments, projects, settings] = await Promise.all([
    supabase
      .from("organization_memberships")
      .select("member_number, title, joined_at, membership_roles(roles(name))")
      .eq("organization_id", org.id)
      .eq("user_id", user.id)
      .maybeSingle(),
    supabase
      .from("employee_profiles")
      .select("job_title, executive_title, department_id, manager_user_id, employment_type, work_location, start_date, end_date")
      .eq("organization_id", org.id)
      .eq("user_id", user.id)
      .maybeSingle(),
    supabase
      .from("intern_profiles")
      .select("institution, degree, graduation_year, department_id, start_date, end_date, status")
      .eq("organization_id", org.id)
      .eq("user_id", user.id)
      .maybeSingle(),
    supabase
      .from("team_members")
      .select("role, teams!inner(id, name, description, department_id, archived_at)")
      .eq("organization_id", org.id)
      .eq("user_id", user.id),
    supabase.from("departments").select("id, name, head_user_id").eq("organization_id", org.id),
    supabase
      .from("project_members")
      .select("role, projects!inner(key, name, status, deleted_at)")
      .eq("organization_id", org.id)
      .eq("user_id", user.id),
    supabase.from("organization_settings").select("timezone").eq("organization_id", org.id).maybeSingle(),
  ]);

  const work = must(employee);
  const study = must(intern);
  const myTeams = (must(teams) ?? [])
    .filter((m) => !m.teams.archived_at)
    .map((m) => ({ id: m.teams.id, name: m.teams.name, description: m.teams.description, departmentId: m.teams.department_id, isLead: m.role === "lead" }))
    .sort((a, b) => a.name.localeCompare(b.name));
  const allDepartments = must(departments) ?? [];
  const department = allDepartments.find((d) => d.id === (work?.department_id ?? study?.department_id));
  const names = await getNames([work?.manager_user_id ?? null, department?.head_user_id ?? null]);
  const member = must(membership);

  return {
    memberNumber: member?.member_number ?? null,
    title: work?.job_title ?? member?.title ?? null,
    joinedAt: member?.joined_at ?? null,
    roles: (member?.membership_roles ?? []).map((r) => r.roles?.name).filter(Boolean).join(", "),
    employee: work,
    intern: study,
    department: department?.name ?? null,
    departmentHead: department?.head_user_id ? (names.get(department.head_user_id) ?? null) : null,
    manager: work?.manager_user_id ? (names.get(work.manager_user_id) ?? null) : null,
    teams: myTeams,
    projects: (must(projects) ?? [])
      .filter((p) => !p.projects.deleted_at)
      .map((p) => ({ key: p.projects.key, name: p.projects.name, status: p.projects.status, role: p.role }))
      .sort((a, b) => a.name.localeCompare(b.name)),
    year: Number(dateIn(safeTimeZone(must(settings)?.timezone)).slice(0, 4)),
  };
});

/** The organizations a person belongs to (a super admin may belong to none). */
export async function getMemberOrganizations() {
  return (await getMyOrganizations()).filter((o) => o.membershipId);
}

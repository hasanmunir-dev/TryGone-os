import "server-only";
import { cache } from "react";
import { notFound } from "next/navigation";
import { getAvatars } from "@/features/members/directory";
import { getCurrentUser, getOrganization } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";

// Project reads use the signed-in user's client, so RLS decides what each
// person (staff or client) can see. Nothing here is cached between users.

function must<T>(result: { data: T; error: { message: string } | null }): T {
  if (result.error) throw new Error(result.error.message);
  return result.data;
}

export async function getProjects(orgId: string) {
  const supabase = await createClient();
  const rows = must(
    await supabase
      .from("projects")
      .select("id, key, name, description, status, visibility, tasks(completed_at)")
      .eq("organization_id", orgId)
      .is("deleted_at", null)
      .is("tasks.deleted_at", null)
      .is("tasks.parent_id", null) // subtasks are part of their parent
      .order("name"),
  );
  return (rows ?? []).map(({ tasks, ...p }) => ({
    ...p,
    totalTasks: tasks.length,
    doneTasks: tasks.filter((t) => t.completed_at).length,
  }));
}

/** The project and what the current user may do in it. 404 without access. */
export const getProject = cache(async (orgSlug: string, projectKey: string) => {
  const org = await getOrganization(orgSlug);
  const supabase = await createClient();
  const project = must(
    await supabase
      .from("projects")
      .select("id, organization_id, key, name, description, status, visibility, team_id")
      .eq("organization_id", org.id)
      .eq("key", projectKey.toUpperCase())
      .is("deleted_at", null)
      .maybeSingle(),
  );
  if (!project) notFound();
  const access = must(await supabase.rpc("my_project_access", { p_project_id: project.id }));
  if (!access) notFound();
  return { org, project, canWrite: access === "write" || access === "manage", canManage: access === "manage" };
});

export type Person = {
  userId: string;
  name: string;
  email: string;
  access: string;
  isExternal: boolean;
  avatarPath: string | null;
};

/** Everyone working on the project: members, role grants, team and lead. */
export const getProjectPeople = cache(async (projectId: string): Promise<Person[]> => {
  const supabase = await createClient();
  const rows = must(await supabase.rpc("project_people", { p_project_id: projectId }));
  const avatars = await getAvatars((rows ?? []).map((p) => p.user_id));
  return (rows ?? []).map((p) => ({
    userId: p.user_id,
    name: p.full_name || p.email,
    email: p.email,
    access: p.access,
    isExternal: p.is_external,
    avatarPath: avatars.get(p.user_id) ?? null,
  }));
});

export async function getStatuses(projectId: string) {
  const supabase = await createClient();
  return (
    must(
      await supabase
        .from("task_statuses")
        .select("id, name, category, color")
        .eq("project_id", projectId)
        .order("position"),
    ) ?? []
  );
}

/** Every task of a project, fetched in pages (the API returns at most 1,000 rows at a time). */
export async function getProjectTasks(projectId: string) {
  const supabase = await createClient();
  const page = async (from: number) =>
    must(
      await supabase
        .from("tasks")
        .select(
          "id, number, title, type, priority, status_id, parent_id, sprint_id, due_at, completed_at, position, task_assignees(user_id), task_labels(label_id)",
        )
        .eq("project_id", projectId)
        .is("deleted_at", null)
        .order("position")
        .order("number")
        .range(from, from + 999),
    ) ?? [];

  const rows = await page(0);
  for (let from = 1000; rows.length === from && from < 20_000; from += 1000) rows.push(...(await page(from)));
  return rows.map(({ task_assignees, task_labels, ...t }) => ({
    ...t,
    assigneeIds: task_assignees.map((a) => a.user_id),
    labelIds: task_labels.map((l) => l.label_id),
  }));
}

/** The organization's labels. Empty for clients, who can't read them. */
export async function getLabels(orgId: string) {
  const supabase = await createClient();
  return must(await supabase.from("labels").select("id, name, color").eq("organization_id", orgId).order("name")) ?? [];
}

export async function getSprints(projectId: string) {
  const supabase = await createClient();
  return (
    must(
      await supabase
        .from("sprints")
        .select("id, name, goal, starts_on, ends_on, status")
        .eq("project_id", projectId)
        .order("starts_on", { ascending: false }),
    ) ?? []
  );
}

export type ProjectTask = Awaited<ReturnType<typeof getProjectTasks>>[number];

/** Names for user ids (comment authors, assignees who left the project…). */
async function getNames(ids: string[]) {
  if (!ids.length) return new Map<string, string>();
  const supabase = await createClient();
  const rows = must(await supabase.from("profiles").select("id, full_name, email").in("id", ids));
  return new Map((rows ?? []).map((p) => [p.id, p.full_name || p.email]));
}

export async function getTask(projectId: string, number: number) {
  const supabase = await createClient();
  const task = must(
    await supabase
      .from("tasks")
      .select(
        "id, number, title, description, type, priority, status_id, sprint_id, due_at, parent_id, created_by, created_at, task_assignees(user_id), task_labels(label_id)",
      )
      .eq("project_id", projectId)
      .eq("number", number)
      .is("deleted_at", null)
      .maybeSingle(),
  );
  if (!task) notFound();

  const [subtasks, comments, activity, parent, files] = await Promise.all([
    supabase
      .from("tasks")
      .select("id, number, title, completed_at")
      .eq("parent_id", task.id)
      .is("deleted_at", null)
      .order("number"),
    supabase
      .from("task_comments")
      .select("id, author_id, body, is_internal, created_at, edited_at")
      .eq("task_id", task.id)
      .is("deleted_at", null)
      .order("created_at"),
    supabase
      .from("task_activity")
      .select("id, actor_id, action, changes, created_at")
      .eq("task_id", task.id)
      .order("created_at", { ascending: false })
      .limit(20),
    task.parent_id
      ? supabase.from("tasks").select("number, title").eq("id", task.parent_id).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    supabase
      .from("task_attachments")
      .select("id, storage_path, file_name, mime_type, size_bytes, uploaded_by")
      .eq("task_id", task.id)
      .order("created_at"),
  ]);

  const ids = [
    ...task.task_assignees.map((a) => a.user_id),
    ...(must(comments) ?? []).map((c) => c.author_id),
    ...(must(activity) ?? []).map((a) => a.actor_id),
    // "assigned" and "unassigned" entries name someone who may no longer be on the task.
    ...(must(activity) ?? []).map((a) => (a.changes as { user_id?: string } | null)?.user_id),
    task.created_by,
  ].filter((id): id is string => Boolean(id));

  return {
    task: {
      ...task,
      assigneeIds: task.task_assignees.map((a) => a.user_id),
      labelIds: task.task_labels.map((l) => l.label_id),
    },
    subtasks: must(subtasks) ?? [],
    comments: must(comments) ?? [],
    activity: must(activity) ?? [],
    parent: must(parent),
    files: must(files) ?? [],
    names: await getNames([...new Set(ids)]),
    avatars: await getAvatars([...new Set(ids)]),
  };
}

/** Open tasks assigned to the current user across the organization's projects. */
export async function getMyTasks(orgId: string) {
  const [user, supabase] = await Promise.all([getCurrentUser(), createClient()]);
  return (
    must(
      await supabase
        .from("tasks")
        .select(
          "id, number, title, type, priority, due_at, projects(key, name), task_statuses(name, color), task_assignees!inner(user_id)",
        )
        .eq("organization_id", orgId)
        .eq("task_assignees.user_id", user.id)
        .is("deleted_at", null)
        .is("completed_at", null)
        .order("due_at", { ascending: true, nullsFirst: false })
        .limit(1000),
    ) ?? []
  );
}

export async function getProjectAccess(projectId: string, orgId: string) {
  const supabase = await createClient();
  const [members, roleGrants, roles] = await Promise.all([
    supabase.from("project_members").select("user_id, role").eq("project_id", projectId),
    supabase.from("project_role_access").select("role_id, access").eq("project_id", projectId),
    supabase.from("roles").select("id, name, is_external").eq("organization_id", orgId).order("position"),
  ]);
  const names = await getNames((must(members) ?? []).map((m) => m.user_id));
  return {
    members: (must(members) ?? [])
      .map((m) => ({ userId: m.user_id, role: m.role, name: names.get(m.user_id) ?? "Unknown" }))
      .sort((a, b) => a.name.localeCompare(b.name)),
    roleGrants: must(roleGrants) ?? [],
    // Empty for clients: they can't read the organization's roles.
    roles: must(roles) ?? [],
  };
}

/** Active organization members, for the "add people" picker (internal users only). */
export async function getOrganizationPeople(orgId: string) {
  const supabase = await createClient();
  const rows = must(
    await supabase
      .from("organization_memberships")
      .select("user_id, membership_roles(roles(name, is_external))")
      .eq("organization_id", orgId)
      .eq("status", "active"),
  );
  const names = await getNames((rows ?? []).map((r) => r.user_id));
  return (rows ?? [])
    .map((r) => {
      const roles = r.membership_roles.map((m) => m.roles).filter((x) => x !== null);
      return {
        userId: r.user_id,
        name: names.get(r.user_id) ?? "Unknown",
        roles: roles.map((x) => x.name).join(", "),
        isExternal: !roles.some((x) => !x.is_external),
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** A project's discussion: the one clients can read, or the team-only one. */
export async function getProjectThread(projectId: string, internal: boolean) {
  const supabase = await createClient();
  return must(
    await supabase
      .from("conversations")
      .select("id")
      .eq("project_id", projectId)
      .eq("is_project_thread", true)
      .eq("is_internal", internal)
      .maybeSingle(),
  );
}

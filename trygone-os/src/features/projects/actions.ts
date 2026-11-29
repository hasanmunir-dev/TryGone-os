"use server";

import { z } from "zod";
import { getUserId, requirePermission } from "@/lib/auth/dal";
import type { FormValues } from "@/lib/form-values";
import { sendQueuedEmailsSoon } from "@/lib/resend/dispatch";
import { ActionError, dbError, runAction } from "@/lib/action";
import type { ActionResult } from "@/lib/action-result";
import { createClient } from "@/lib/supabase/server";
import { keysOf, LABEL_COLORS, PRIORITIES, PROJECT_ROLES, PROJECT_STATUSES, TASK_TYPES, VISIBILITIES } from "./meta";

// Every write uses the signed-in user's client: RLS and database guards are
// the authorization. An update that matches no row means "not allowed".

const uuid = z.uuid();
const title = z.string().trim().min(1, "Give it a title.").max(300, "Keep the title under 300 characters.");
const projectName = z.string().trim().min(2, "Use at least 2 characters.").max(120);
const description = z.string().trim().max(20_000);
const dueDate = z.union([z.literal(""), z.iso.date()]);
/** Dates are stored as the end of that day in UTC. */
const toDueAt = (date: string) => (date ? `${date}T23:59:59Z` : null);

const NOT_ALLOWED = "You don't have permission to do that.";

// ---------------------------------------------------------------------------
// Projects
// ---------------------------------------------------------------------------
export async function createProject(input: {
  orgSlug: string;
  name: string;
  key: string;
  description: string;
  visibility: string;
}): Promise<ActionResult<{ key: string }>> {
  return runAction(async () => {
    const data = z
      .object({
        orgSlug: z.string(),
        name: projectName,
        key: z
          .string()
          .trim()
          .toUpperCase()
          .regex(/^[A-Z][A-Z0-9]{1,9}$/, "The key is 2–10 letters or numbers, starting with a letter."),
        description,
        visibility: z.enum(keysOf(VISIBILITIES)),
      })
      .parse(input);
    const org = await requirePermission(data.orgSlug, "projects.create");
    const supabase = await createClient();
    // No .select() here: the new row only becomes readable after the insert's
    // own triggers have run.
    const { error } = await supabase.from("projects").insert({
      organization_id: org.id,
      name: data.name,
      key: data.key,
      description: data.description || null,
      visibility: data.visibility,
    });
    if (error) throw dbError(error, `Another project already uses the key ${data.key}.`);
    return { ok: true, message: "Project created.", data: { key: data.key } };
  });
}

export async function updateProject(input: {
  projectId: string;
  name: string;
  description: string;
  status: string;
  visibility: string;
  teamId: string;
}): Promise<ActionResult> {
  return runAction(async () => {
    const data = z
      .object({
        projectId: uuid,
        name: projectName,
        description,
        status: z.enum(keysOf(PROJECT_STATUSES)),
        visibility: z.enum(keysOf(VISIBILITIES)),
        teamId: z.union([z.literal(""), uuid]),
      })
      .parse(input);
    const supabase = await createClient();
    const { data: rows, error } = await supabase
      .from("projects")
      .update({
        name: data.name,
        description: data.description || null,
        status: data.status,
        visibility: data.visibility,
        team_id: data.teamId || null,
      })
      .eq("id", data.projectId)
      .select("id");
    if (error) throw dbError(error);
    if (!rows.length) throw new ActionError(NOT_ALLOWED);
    return { ok: true, message: "Project saved." };
  });
}

export async function deleteProject(input: { projectId: string }): Promise<ActionResult> {
  return runAction(async () => {
    const { projectId } = z.object({ projectId: uuid }).parse(input);
    const supabase = await createClient();
    const { data: rows, error } = await supabase.from("projects").delete().eq("id", projectId).select("id");
    if (error) throw dbError(error);
    if (!rows.length) throw new ActionError(NOT_ALLOWED);
    return { ok: true, message: "Project deleted." };
  });
}

// ---------------------------------------------------------------------------
// Who is on a project
// ---------------------------------------------------------------------------
const projectRole = z.enum(keysOf(PROJECT_ROLES));

export async function addProjectMembers(input: {
  projectId: string;
  organizationId: string;
  userIds: string[];
  role: string;
}): Promise<ActionResult> {
  return runAction(async () => {
    const data = z
      .object({
        projectId: uuid,
        organizationId: uuid,
        userIds: z.array(uuid).min(1, "Choose at least one person.").max(100),
        role: projectRole,
      })
      .parse(input);
    const supabase = await createClient();
    const { error } = await supabase.from("project_members").upsert(
      data.userIds.map((userId) => ({
        project_id: data.projectId,
        organization_id: data.organizationId,
        user_id: userId,
        role: data.role,
      })),
      { onConflict: "project_id,user_id" },
    );
    if (error) throw dbError(error);
    return { ok: true, message: data.userIds.length === 1 ? "Person added." : "People added." };
  });
}

export async function setProjectMemberRole(input: { projectId: string; userId: string; role: string }): Promise<ActionResult> {
  return runAction(async () => {
    const data = z.object({ projectId: uuid, userId: uuid, role: projectRole }).parse(input);
    const supabase = await createClient();
    const { data: rows, error } = await supabase
      .from("project_members")
      .update({ role: data.role })
      .eq("project_id", data.projectId)
      .eq("user_id", data.userId)
      .select("user_id");
    if (error) throw dbError(error);
    if (!rows.length) throw new ActionError(NOT_ALLOWED);
    return { ok: true, message: "Access changed." };
  });
}

export async function removeProjectMember(input: { projectId: string; userId: string }): Promise<ActionResult> {
  return runAction(async () => {
    const data = z.object({ projectId: uuid, userId: uuid }).parse(input);
    const supabase = await createClient();
    const { data: rows, error } = await supabase
      .from("project_members")
      .delete()
      .eq("project_id", data.projectId)
      .eq("user_id", data.userId)
      .select("user_id");
    if (error) throw dbError(error);
    if (!rows.length) throw new ActionError(NOT_ALLOWED);
    return { ok: true, message: "Person removed from the project." };
  });
}

export async function setProjectRoleAccess(input: {
  projectId: string;
  organizationId: string;
  roleId: string;
  access: string;
}): Promise<ActionResult> {
  return runAction(async () => {
    const data = z
      .object({ projectId: uuid, organizationId: uuid, roleId: uuid, access: z.enum(["member", "viewer"]) })
      .parse(input);
    const supabase = await createClient();
    const { error } = await supabase.from("project_role_access").upsert(
      {
        project_id: data.projectId,
        organization_id: data.organizationId,
        role_id: data.roleId,
        access: data.access,
      },
      { onConflict: "project_id,role_id" },
    );
    if (error) throw dbError(error);
    return { ok: true, message: "Role access saved." };
  });
}

export async function removeProjectRoleAccess(input: { projectId: string; roleId: string }): Promise<ActionResult> {
  return runAction(async () => {
    const data = z.object({ projectId: uuid, roleId: uuid }).parse(input);
    const supabase = await createClient();
    const { data: rows, error } = await supabase
      .from("project_role_access")
      .delete()
      .eq("project_id", data.projectId)
      .eq("role_id", data.roleId)
      .select("role_id");
    if (error) throw dbError(error);
    if (!rows.length) throw new ActionError(NOT_ALLOWED);
    return { ok: true, message: "Role access removed." };
  });
}

// ---------------------------------------------------------------------------
// Tasks
// ---------------------------------------------------------------------------
export async function createTask(input: {
  projectId: string;
  organizationId: string;
  statusId: string;
  title: string;
  type?: string;
  priority?: string;
  parentId?: string;
  dueDate?: string;
  assigneeIds?: string[];
}): Promise<ActionResult<{ number: number }>> {
  return runAction(async () => {
    const data = z
      .object({
        projectId: uuid,
        organizationId: uuid,
        statusId: uuid,
        title,
        type: z.enum(keysOf(TASK_TYPES)).default("task"),
        priority: z.enum(keysOf(PRIORITIES)).default("none"),
        parentId: uuid.optional(),
        dueDate: dueDate.default(""),
        assigneeIds: z.array(uuid).max(20).default([]),
      })
      .parse(input);
    const supabase = await createClient();
    const { data: task, error } = await supabase
      .from("tasks")
      .insert({
        project_id: data.projectId,
        organization_id: data.organizationId,
        status_id: data.statusId,
        number: 0, // assigned by the database
        title: data.title,
        type: data.type,
        priority: data.priority,
        parent_id: data.parentId ?? null,
        due_at: toDueAt(data.dueDate),
        position: Date.now() / 1000, // new tasks go to the end of their column
      })
      .select("id, number")
      .single();
    if (error) throw dbError(error);

    if (data.assigneeIds.length) {
      const { error: assignError } = await supabase.from("task_assignees").insert(
        data.assigneeIds.map((userId) => ({
          task_id: task.id,
          project_id: data.projectId,
          organization_id: data.organizationId,
          user_id: userId,
        })),
      );
      if (assignError) {
        return { ok: true, message: `Task created, but not assigned: ${dbError(assignError).message}`, data: { number: task.number } };
      }
      sendQueuedEmailsSoon();
    }
    return { ok: true, data: { number: task.number } };
  });
}

export async function updateTask(input: {
  taskId: string;
  title?: string;
  description?: string;
  statusId?: string;
  priority?: string;
  type?: string;
  dueDate?: string;
  position?: number;
  sprintId?: string;
}): Promise<ActionResult> {
  return runAction(async () => {
    const data = z
      .object({
        taskId: uuid,
        title: title.optional(),
        description: description.optional(),
        statusId: uuid.optional(),
        priority: z.enum(keysOf(PRIORITIES)).optional(),
        type: z.enum(keysOf(TASK_TYPES)).optional(),
        dueDate: dueDate.optional(),
        position: z.number().finite().optional(),
        sprintId: z.union([z.literal(""), uuid]).optional(),
      })
      .parse(input);
    const supabase = await createClient();
    const { data: rows, error } = await supabase
      .from("tasks")
      .update({
        title: data.title,
        description: data.description === undefined ? undefined : data.description || null,
        status_id: data.statusId,
        priority: data.priority,
        type: data.type,
        due_at: data.dueDate === undefined ? undefined : toDueAt(data.dueDate),
        position: data.position,
        sprint_id: data.sprintId === undefined ? undefined : data.sprintId || null,
      })
      .eq("id", data.taskId)
      .select("id");
    if (error) throw dbError(error);
    if (!rows.length) throw new ActionError(NOT_ALLOWED);
    return { ok: true };
  });
}

/** Soft delete, including subtasks. */
export async function deleteTask(input: { taskId: string }): Promise<ActionResult> {
  return runAction(async () => {
    const { taskId } = z.object({ taskId: uuid }).parse(input);
    const supabase = await createClient();
    const { data: rows, error } = await supabase
      .from("tasks")
      .update({ deleted_at: new Date().toISOString() })
      .or(`id.eq.${taskId},parent_id.eq.${taskId}`)
      .is("deleted_at", null)
      .select("id");
    if (error) throw dbError(error);
    if (!rows.length) throw new ActionError(NOT_ALLOWED);
    return { ok: true, message: "Task deleted." };
  });
}

export async function setAssignee(input: {
  taskId: string;
  projectId: string;
  organizationId: string;
  userId: string;
  assigned: boolean;
}): Promise<ActionResult> {
  return runAction(async () => {
    const data = z
      .object({ taskId: uuid, projectId: uuid, organizationId: uuid, userId: uuid, assigned: z.boolean() })
      .parse(input);
    const supabase = await createClient();
    if (data.assigned) {
      const { error } = await supabase.from("task_assignees").insert({
        task_id: data.taskId,
        project_id: data.projectId,
        organization_id: data.organizationId,
        user_id: data.userId,
      });
      if (error && error.code !== "23505") throw dbError(error);
      sendQueuedEmailsSoon();
    } else {
      const { data: rows, error } = await supabase
        .from("task_assignees")
        .delete()
        .eq("task_id", data.taskId)
        .eq("user_id", data.userId)
        .select("user_id");
      if (error) throw dbError(error);
      if (!rows.length) throw new ActionError(NOT_ALLOWED);
    }
    return { ok: true };
  });
}

// ---------------------------------------------------------------------------
// Comments
// ---------------------------------------------------------------------------
export async function addComment(input: {
  taskId: string;
  projectId: string;
  organizationId: string;
  body: string;
  mentionedUserIds: string[];
  isInternal: boolean;
}): Promise<ActionResult> {
  return runAction(async () => {
    const data = z
      .object({
        taskId: uuid,
        projectId: uuid,
        organizationId: uuid,
        body: z.string().trim().min(1, "Write a comment first.").max(20_000),
        mentionedUserIds: z.array(uuid).max(20),
        isInternal: z.boolean(),
      })
      .parse(input);
    const user = await getUserId();
    if (!user) throw new ActionError("Sign in again.");
    const supabase = await createClient();
    const { error } = await supabase.from("task_comments").insert({
      task_id: data.taskId,
      project_id: data.projectId,
      organization_id: data.organizationId,
      author_id: user.id,
      body: data.body,
      mentioned_user_ids: data.mentionedUserIds, // the database drops anyone without access
      is_internal: data.isInternal,
    });
    if (error) throw dbError(error);
    if (data.mentionedUserIds.length) sendQueuedEmailsSoon();
    return { ok: true };
  });
}

export async function deleteComment(input: { commentId: string }): Promise<ActionResult> {
  return runAction(async () => {
    const { commentId } = z.object({ commentId: uuid }).parse(input);
    const supabase = await createClient();
    const { data: rows, error } = await supabase.from("task_comments").delete().eq("id", commentId).select("id");
    if (error) throw dbError(error);
    if (!rows.length) throw new ActionError(NOT_ALLOWED);
    return { ok: true, message: "Comment deleted." };
  });
}

// ---------------------------------------------------------------------------
// Labels
// ---------------------------------------------------------------------------
export async function createLabel(
  ctx: { organizationId: string; taskId: string },
  values: FormValues,
): Promise<ActionResult> {
  return runAction(async () => {
    const data = z
      .object({
        organizationId: uuid,
        taskId: uuid,
        name: z.string().trim().min(1, "Name the label.").max(40),
        color: z.enum(keysOf(LABEL_COLORS)),
      })
      .parse({ ...ctx, ...values });
    const supabase = await createClient();
    const { data: label, error } = await supabase
      .from("labels")
      .insert({ organization_id: data.organizationId, name: data.name, color: data.color })
      .select("id")
      .single();
    if (error) throw dbError(error, "A label with that name already exists. Tick it in the list.");
    const { data: task } = await supabase.from("tasks").select("project_id").eq("id", data.taskId).single();
    if (!task) throw new ActionError(NOT_ALLOWED);
    const { error: linkError } = await supabase.from("task_labels").insert({
      task_id: data.taskId,
      label_id: label.id,
      project_id: task.project_id,
      organization_id: data.organizationId,
    });
    if (linkError) throw dbError(linkError);
    return { ok: true, message: "Label added." };
  });
}

export async function setTaskLabel(input: {
  taskId: string;
  projectId: string;
  organizationId: string;
  labelId: string;
  on: boolean;
}): Promise<ActionResult> {
  return runAction(async () => {
    const data = z
      .object({ taskId: uuid, projectId: uuid, organizationId: uuid, labelId: uuid, on: z.boolean() })
      .parse(input);
    const supabase = await createClient();
    if (data.on) {
      const { error } = await supabase.from("task_labels").insert({
        task_id: data.taskId,
        project_id: data.projectId,
        organization_id: data.organizationId,
        label_id: data.labelId,
      });
      if (error && error.code !== "23505") throw dbError(error);
    } else {
      const { data: rows, error } = await supabase
        .from("task_labels")
        .delete()
        .eq("task_id", data.taskId)
        .eq("label_id", data.labelId)
        .select("label_id");
      if (error) throw dbError(error);
      if (!rows.length) throw new ActionError(NOT_ALLOWED);
    }
    return { ok: true };
  });
}

// ---------------------------------------------------------------------------
// Sprints (project leads)
// ---------------------------------------------------------------------------
export async function saveSprint(
  ctx: { projectId: string; organizationId: string; sprintId?: string },
  values: FormValues,
): Promise<ActionResult> {
  return runAction(async () => {
    const data = z
      .object({
        name: z.string().trim().min(1, "Name the sprint.").max(80),
        goal: z.string().trim().max(500),
        startsOn: z.iso.date("Choose a start date."),
        endsOn: z.iso.date("Choose an end date."),
      })
      .parse(values);
    if (data.endsOn < data.startsOn) throw new ActionError("The sprint ends before it starts.");
    const row = { name: data.name, goal: data.goal || null, starts_on: data.startsOn, ends_on: data.endsOn };
    const supabase = await createClient();
    if (ctx.sprintId) {
      const { data: rows, error } = await supabase
        .from("sprints")
        .update(row)
        .eq("id", uuid.parse(ctx.sprintId))
        .select("id");
      if (error) throw dbError(error);
      if (!rows.length) throw new ActionError(NOT_ALLOWED);
    } else {
      const { error } = await supabase.from("sprints").insert({
        ...row,
        project_id: uuid.parse(ctx.projectId),
        organization_id: uuid.parse(ctx.organizationId),
      });
      if (error) throw dbError(error);
    }
    return { ok: true, message: "Sprint saved." };
  });
}

/** Completing a sprint sends its unfinished tasks back to the backlog. */
export async function setSprintStatus(input: { sprintId: string; status: "active" | "completed" }): Promise<ActionResult> {
  return runAction(async () => {
    const data = z.object({ sprintId: uuid, status: z.enum(["active", "completed"]) }).parse(input);
    const supabase = await createClient();
    const { data: rows, error } = await supabase
      .from("sprints")
      .update({ status: data.status })
      .eq("id", data.sprintId)
      .select("id");
    if (error) throw dbError(error, "Complete the active sprint before starting another.");
    if (!rows.length) throw new ActionError(NOT_ALLOWED);
    if (data.status === "completed") {
      const { error: moveError } = await supabase
        .from("tasks")
        .update({ sprint_id: null })
        .eq("sprint_id", data.sprintId)
        .is("completed_at", null);
      if (moveError) throw dbError(moveError);
    }
    return { ok: true, message: data.status === "active" ? "Sprint started." : "Sprint completed." };
  });
}

export async function deleteSprint(input: { sprintId: string }): Promise<ActionResult> {
  return runAction(async () => {
    const { sprintId } = z.object({ sprintId: uuid }).parse(input);
    const supabase = await createClient();
    const { data: rows, error } = await supabase.from("sprints").delete().eq("id", sprintId).select("id");
    if (error) throw dbError(error);
    if (!rows.length) throw new ActionError(NOT_ALLOWED);
    return { ok: true, message: "Sprint deleted. Its tasks are in the backlog." };
  });
}

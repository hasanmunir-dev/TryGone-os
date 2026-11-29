"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Trash2Icon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ConfirmButton } from "@/components/forms/confirm-button";
import { Dropdown } from "@/components/forms/dropdown";
import { Textarea } from "@/components/forms/native";
import { useOptimisticAction } from "@/hooks/use-optimistic-action";
import { useServerAction } from "@/hooks/use-server-action";
import { formatDate } from "@/lib/format";
import { FormDialog } from "@/components/forms/form-dialog";
import {
  addComment,
  createLabel,
  createTask,
  deleteComment,
  deleteTask,
  setAssignee,
  setTaskLabel,
  updateTask,
} from "../actions";
import { keysOf, LABEL_COLORS, PRIORITIES, TASK_TYPES } from "../meta";

type Ids = { projectId: string; organizationId: string; taskId: string };

export function TaskBody({
  taskId,
  title,
  description,
  canWrite,
}: {
  taskId: string;
  title: string;
  description: string;
  canWrite: boolean;
}) {
  const { pending, run } = useServerAction();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState({ title, description });

  if (!editing) {
    return (
      <div className="space-y-3">
        <div className="flex items-start justify-between gap-3">
          <h2 className="font-serif text-2xl leading-snug">{title}</h2>
          {canWrite ? (
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setDraft({ title, description });
                setEditing(true);
              }}
            >
              Edit
            </Button>
          ) : null}
        </div>
        <p className="text-sm leading-relaxed break-words whitespace-pre-wrap">
          {description || <span className="text-muted-foreground">No description.</span>}
        </p>
      </div>
    );
  }

  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        run(
          () => updateTask({ taskId, ...draft }),
          () => setEditing(false),
        );
      }}
    >
      <Input
        aria-label="Title"
        required
        maxLength={300}
        value={draft.title}
        onChange={(e) => setDraft((d) => ({ ...d, title: e.target.value }))}
      />
      <Textarea
        aria-label="Description"
        className="min-h-40"
        value={draft.description}
        onChange={(e) => setDraft((d) => ({ ...d, description: e.target.value }))}
      />
      <div className="flex gap-2">
        <Button type="submit" disabled={pending || !draft.title.trim()}>
          {pending ? "Saving…" : "Save"}
        </Button>
        <Button type="button" variant="ghost" disabled={pending} onClick={() => setEditing(false)}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

export function TaskFields({
  base,
  taskId,
  projectId,
  organizationId,
  statusId,
  priority,
  type,
  dueDate,
  assigneeIds,
  statuses,
  people,
  canWrite,
  showAssignees,
  sprintId,
  sprints,
  labelIds,
  labels,
}: Ids & {
  sprintId: string;
  sprints: { id: string; name: string; status: string }[];
  labelIds: string[];
  labels: { id: string; name: string; color: string }[];
  /** False for clients: who does the work is not shown. */
  showAssignees: boolean;
  base: string;
  statusId: string;
  priority: string;
  type: string;
  dueDate: string;
  assigneeIds: string[];
  statuses: { id: string; name: string }[];
  people: { userId: string; name: string }[];
  canWrite: boolean;
}) {
  const router = useRouter();
  // Changes show at once and fall back if the database refuses them.
  const fields = useOptimisticAction({ statusId, priority, type, sprintId, assigneeIds, labelIds });
  const { value } = fields;
  const save = (patch: { statusId?: string; priority?: string; type?: string; sprintId?: string; dueDate?: string }) =>
    fields.change({ ...value, ...patch }, () => updateTask({ taskId, ...patch }));
  const disabled = !canWrite || fields.pending;

  if (!canWrite) {
    const rows: [string, string][] = [
      ["Status", statuses.find((s) => s.id === statusId)?.name ?? "—"],
      ["Priority", PRIORITIES[priority as keyof typeof PRIORITIES]?.label ?? "—"],
      ["Type", TASK_TYPES[type as keyof typeof TASK_TYPES]?.label ?? "—"],
      ["Due date", dueDate ? formatDate(dueDate) : "—"],
      // Who is working on it is for the team only.
      ...(showAssignees
        ? [["Assignees", people.filter((p) => assigneeIds.includes(p.userId)).map((p) => p.name).join(", ") || "—"] as [string, string]]
        : []),
    ];
    return (
      <dl className="space-y-3 rounded-lg border bg-card p-4">
        {rows.map(([term, detail]) => (
          <div key={term}>
            <dt className="text-xs text-muted-foreground">{term}</dt>
            <dd className="text-sm">{detail}</dd>
          </div>
        ))}
      </dl>
    );
  }

  return (
    <div className="space-y-4 rounded-lg border bg-card p-4">
      <Field>
        <FieldLabel htmlFor="d-status">Status</FieldLabel>
        <Dropdown
          id="d-status"
          className="w-full"
          value={value.statusId}
          disabled={disabled}
          onChange={(next) => save({ statusId: next })}
          options={statuses.map((s) => ({ value: s.id, label: s.name }))}
        />
      </Field>
      <Field>
        <FieldLabel htmlFor="d-priority">Priority</FieldLabel>
        <Dropdown
          id="d-priority"
          className="w-full"
          value={value.priority}
          disabled={disabled}
          onChange={(next) => save({ priority: next })}
          options={keysOf(PRIORITIES).map((p) => ({ value: p, label: PRIORITIES[p].label }))}
        />
      </Field>
      <Field>
        <FieldLabel htmlFor="d-type">Type</FieldLabel>
        <Dropdown
          id="d-type"
          className="w-full"
          value={value.type}
          disabled={disabled}
          onChange={(next) => save({ type: next })}
          options={keysOf(TASK_TYPES).map((t) => ({ value: t, label: TASK_TYPES[t].label }))}
        />
      </Field>
      <Field>
        <FieldLabel htmlFor="d-due">Due date</FieldLabel>
        <Input
          id="d-due"
          type="date"
          key={dueDate}
          defaultValue={dueDate}
          disabled={disabled}
          // Save when the field is left, not on every keystroke of the year.
          onBlur={(e) => {
            if (e.target.value !== dueDate) save({ dueDate: e.target.value });
          }}
        />
      </Field>
      {/* Sprints and labels organise the team's work; clients don't set them. */}
      {showAssignees && sprints.length ? (
        <Field>
          <FieldLabel htmlFor="d-sprint">Sprint</FieldLabel>
          <Dropdown
            id="d-sprint"
            className="w-full"
            value={value.sprintId}
            disabled={disabled}
            onChange={(next) => save({ sprintId: next })}
            options={[
              { value: "", label: "Backlog" },
              ...sprints
                .filter((s) => s.status !== "completed" || s.id === sprintId)
                .map((s) => ({ value: s.id, label: s.status === "active" ? `${s.name} (active)` : s.name })),
            ]}
          />
        </Field>
      ) : null}
      {showAssignees ? (
        <fieldset className="space-y-1.5">
          <legend className="mb-1 text-sm font-medium">Labels</legend>
          <div className="max-h-40 space-y-1.5 overflow-y-auto">
            {labels.map((l) => (
              <label key={l.id} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  className="accent-primary"
                  checked={value.labelIds.includes(l.id)}
                  disabled={disabled}
                  onChange={(e) => {
                    const on = e.target.checked;
                    const next = on ? [...value.labelIds, l.id] : value.labelIds.filter((id) => id !== l.id);
                    fields.change({ ...value, labelIds: next }, () =>
                      setTaskLabel({ taskId, projectId, organizationId, labelId: l.id, on }),
                    );
                  }}
                />
                <span className="size-2.5 rounded-full" style={{ backgroundColor: l.color }} />
                <span className="truncate">{l.name}</span>
              </label>
            ))}
          </div>
          {canWrite ? (
            <FormDialog
              label="New label"
              size="xs"
              variant="outline"
              title="New label"
              fields={[
                { name: "name", label: "Name", required: true, maxLength: 40 },
                {
                  name: "color",
                  label: "Colour",
                  type: "select",
                  options: Object.entries(LABEL_COLORS).map(([value, label]) => ({ value, label })),
                },
              ]}
              action={createLabel.bind(null, { organizationId, taskId })}
              submitLabel="Add label"
            />
          ) : null}
        </fieldset>
      ) : null}
      {showAssignees ? (
      <fieldset className="space-y-1.5">
        <legend className="mb-1 text-sm font-medium">Assignees</legend>
        <div className="max-h-48 space-y-1.5 overflow-y-auto">
          {people.map((p) => (
            <label key={p.userId} className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="accent-primary"
                checked={value.assigneeIds.includes(p.userId)}
                disabled={disabled}
                onChange={(e) => {
                  const assigned = e.target.checked;
                  const next = assigned
                    ? [...value.assigneeIds, p.userId]
                    : value.assigneeIds.filter((id) => id !== p.userId);
                  fields.change({ ...value, assigneeIds: next }, () =>
                    setAssignee({ taskId, projectId, organizationId, userId: p.userId, assigned }),
                  );
                }}
              />
              <span className="truncate">{p.name}</span>
            </label>
          ))}
          {!people.length ? <p className="text-sm text-muted-foreground">Add people to the project first.</p> : null}
        </div>
      </fieldset>
      ) : null}
      {canWrite ? (
        <ConfirmButton
          variant="ghost"
          size="sm"
          title="Delete this task?"
          description="The task and its subtasks disappear from the project."
          confirmLabel="Delete"
          action={() => deleteTask({ taskId })}
          onDone={() => router.push(base)}
        >
          <Trash2Icon /> Delete task
        </ConfirmButton>
      ) : null}
    </div>
  );
}

export function AddSubtask({ projectId, organizationId, taskId, statusId }: Ids & { statusId: string }) {
  const { pending, run } = useServerAction();
  const [title, setTitle] = useState("");
  return (
    <form
      className="flex gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        run(
          () => createTask({ projectId, organizationId, statusId, title, type: "subtask", parentId: taskId }),
          () => setTitle(""),
        );
      }}
    >
      <Input
        disabled={pending}
        aria-label="New subtask"
        placeholder="Add a subtask"
        maxLength={300}
        value={title}
        onChange={(e) => setTitle(e.target.value)}
      />
      <Button type="submit" variant="outline" disabled={pending || !title.trim()}>
        Add
      </Button>
    </form>
  );
}

export function CommentForm({
  projectId,
  organizationId,
  taskId,
  people: everyone,
  canBeInternal,
}: Ids & {
  people: { userId: string; name: string; isExternal: boolean }[];
  /** Staff choose who reads a comment; it stays internal unless they say otherwise. */
  canBeInternal: boolean;
}) {
  const { pending, run } = useServerAction();
  const [body, setBody] = useState("");
  const [mentioned, setMentioned] = useState<string[]>([]);
  const [forClients, setForClients] = useState(false);
  const isInternal = canBeInternal && !forClients;
  const people = isInternal ? everyone.filter((p) => !p.isExternal) : everyone;

  return (
    <form
      className="space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        run(
          () =>
            addComment({
              taskId,
              projectId,
              organizationId,
              body,
              mentionedUserIds: mentioned.filter((id) => people.some((p) => p.userId === id)),
              isInternal,
            }),
          () => {
            setBody("");
            setMentioned([]);
            setForClients(false);
          },
        );
      }}
    >
      <Textarea
        disabled={pending}
        aria-label="Comment"
        placeholder={isInternal ? "Write an internal note (clients can't see it)" : "Write a comment"}
        value={body}
        onChange={(e) => setBody(e.target.value)}
      />
      {canBeInternal ? (
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            className="accent-primary"
            disabled={pending}
            checked={forClients}
            onChange={(e) => setForClients(e.target.checked)}
          />
          Show this comment to clients
        </label>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" disabled={pending || !body.trim()}>
          {pending ? "Posting…" : isInternal ? "Add internal note" : "Comment"}
        </Button>
        {people.length ? (
          <Dropdown
            aria-label="Notify someone"
            className="w-44"
            value=""
            placeholder="Notify…"
            onChange={(id) => setMentioned((ids) => [...new Set([...ids, id])])}
            options={people.map((p) => ({ value: p.userId, label: p.name }))}
          />
        ) : null}
        {mentioned.map((id) => (
          <Button
            key={id}
            type="button"
            variant="secondary"
            size="xs"
            onClick={() => setMentioned((ids) => ids.filter((x) => x !== id))}
            title="Remove"
          >
            {people.find((p) => p.userId === id)?.name} ×
          </Button>
        ))}
      </div>
    </form>
  );
}

export function DeleteCommentButton({ commentId }: { commentId: string }) {
  return (
    <ConfirmButton
      variant="ghost"
      size="xs"
      title="Delete this comment?"
      description="This can't be undone."
      confirmLabel="Delete"
      action={() => deleteComment({ commentId })}
    >
      Delete
    </ConfirmButton>
  );
}

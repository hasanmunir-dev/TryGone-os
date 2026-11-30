"use client";

import { useState } from "react";
import { PlusIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { DatePicker } from "@/components/forms/date-picker";
import { Dropdown } from "@/components/forms/dropdown";
import { useServerAction } from "@/hooks/use-server-action";
import { createTask } from "../actions";
import { keysOf, PRIORITIES, TASK_TYPES } from "../meta";

export function NewTaskDialog({
  projectId,
  organizationId,
  statuses,
  defaultStatusId,
  people,
  canAssign,
}: {
  /** Clients can't choose who does the work. */
  canAssign: boolean;
  projectId: string;
  organizationId: string;
  statuses: { id: string; name: string }[];
  defaultStatusId: string;
  people: { userId: string; name: string }[];
}) {
  const { pending, run } = useServerAction();
  const [open, setOpen] = useState(false);
  const blank = { title: "", type: "task", priority: "none", statusId: defaultStatusId, dueDate: "", assigneeId: "" };
  const [values, setValues] = useState(blank);
  const pick = (key: keyof typeof blank) => (value: string) => setValues((v) => ({ ...v, [key]: value }));
  const set = (key: keyof typeof blank) => (e: { target: { value: string } }) => pick(key)(e.target.value);

  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <PlusIcon data-icon="inline-start" /> New task
      </Button>
      <Dialog open={open} onOpenChange={(o) => !pending && setOpen(o)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>New task</DialogTitle>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const { assigneeId, ...task } = values;
              run(
                () =>
                  createTask({ ...task, projectId, organizationId, assigneeIds: assigneeId ? [assigneeId] : [] }),
                () => {
                  setValues(blank);
                  setOpen(false);
                },
              );
            }}
          >
            <FieldGroup>
              <Field>
                <FieldLabel htmlFor="t-title">Title</FieldLabel>
                <Input id="t-title" required autoFocus maxLength={300} value={values.title} onChange={set("title")} />
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field>
                  <FieldLabel htmlFor="t-type">Type</FieldLabel>
                  <Dropdown
                    id="t-type"
                    className="w-full"
                    value={values.type}
                    onChange={pick("type")}
                    options={keysOf(TASK_TYPES)
                      .filter((t) => t !== "subtask")
                      .map((t) => ({ value: t, label: TASK_TYPES[t].label }))}
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="t-priority">Priority</FieldLabel>
                  <Dropdown
                    id="t-priority"
                    className="w-full"
                    value={values.priority}
                    onChange={pick("priority")}
                    options={keysOf(PRIORITIES).map((p) => ({ value: p, label: PRIORITIES[p].label }))}
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="t-status">Status</FieldLabel>
                  <Dropdown
                    id="t-status"
                    className="w-full"
                    value={values.statusId}
                    onChange={pick("statusId")}
                    options={statuses.map((s) => ({ value: s.id, label: s.name }))}
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="t-due">Due date</FieldLabel>
                  <DatePicker id="t-due" value={values.dueDate} onChange={pick("dueDate")} />
                </Field>
              </div>
              {canAssign ? (
                <Field>
                  <FieldLabel htmlFor="t-assignee">Assignee</FieldLabel>
                  <Dropdown
                    id="t-assignee"
                    className="w-full"
                    value={values.assigneeId}
                    onChange={pick("assigneeId")}
                    options={[{ value: "", label: "Unassigned" }, ...people.map((p) => ({ value: p.userId, label: p.name }))]}
                  />
                </Field>
              ) : null}
              <Button type="submit" disabled={pending || !values.title.trim()}>
                {pending ? "Creating…" : "Create task"}
              </Button>
            </FieldGroup>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}

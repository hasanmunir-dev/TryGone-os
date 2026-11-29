"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ConfirmButton } from "@/components/forms/confirm-button";
import { Dropdown, toOptions } from "@/components/forms/dropdown";
import { Textarea } from "@/components/forms/native";
import { useServerAction } from "@/hooks/use-server-action";
import { deleteProject, updateProject } from "../actions";
import { PROJECT_STATUSES, VISIBILITIES } from "../meta";

export function ProjectSettingsForm({
  projectId,
  initial,
  teams,
}: {
  projectId: string;
  initial: { name: string; description: string; status: string; visibility: string; teamId: string };
  teams: { id: string; name: string }[];
}) {
  const { pending, run } = useServerAction();
  const [values, setValues] = useState(initial);
  const pick = (key: keyof typeof initial) => (value: string) => setValues((v) => ({ ...v, [key]: value }));
  const set = (key: keyof typeof initial) => (e: { target: { value: string } }) => pick(key)(e.target.value);

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        run(() => updateProject({ projectId, ...values }));
      }}
    >
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor="s-name">Name</FieldLabel>
          <Input id="s-name" required value={values.name} onChange={set("name")} />
        </Field>
        <Field>
          <FieldLabel htmlFor="s-description">Description</FieldLabel>
          <Textarea id="s-description" value={values.description} onChange={set("description")} />
        </Field>
        <Field>
          <FieldLabel htmlFor="s-status">Status</FieldLabel>
          <Dropdown id="s-status" className="w-full" value={values.status} onChange={pick("status")} options={toOptions(PROJECT_STATUSES)} />
        </Field>
        <Field>
          <FieldLabel htmlFor="s-visibility">Who can see it</FieldLabel>
          <Dropdown id="s-visibility" className="w-full" value={values.visibility} onChange={pick("visibility")} options={toOptions(VISIBILITIES)} />
        </Field>
        <Field>
          <FieldLabel htmlFor="s-team">Team</FieldLabel>
          <Dropdown
            id="s-team"
            className="w-full"
            value={values.teamId}
            onChange={pick("teamId")}
            options={[{ value: "", label: "No team" }, ...teams.map((t) => ({ value: t.id, label: t.name }))]}
          />
          <p className="text-sm text-muted-foreground">Everyone in the team can create and edit this project&apos;s tasks.</p>
        </Field>
        <div>
          <Button type="submit" disabled={pending || values.name.trim().length < 2}>
            {pending ? "Saving…" : "Save changes"}
          </Button>
        </div>
      </FieldGroup>
    </form>
  );
}

export function DeleteProjectButton({ projectId, name, backTo }: { projectId: string; name: string; backTo: string }) {
  const router = useRouter();
  return (
    <ConfirmButton
      variant="destructive"
      title={`Delete ${name}?`}
      description="Its tasks, comments and discussion are permanently deleted. To keep them, set the status to Archived instead."
      confirmLabel="Delete project"
      action={() => deleteProject({ projectId })}
      onDone={() => router.push(backTo)}
    >
      Delete project
    </ConfirmButton>
  );
}

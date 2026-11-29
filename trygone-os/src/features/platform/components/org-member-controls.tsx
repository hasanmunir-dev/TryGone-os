"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, FieldLabel } from "@/components/ui/field";
import { Dropdown } from "@/components/forms/dropdown";
import { useOptimisticAction } from "@/hooks/use-optimistic-action";
import { addOrganizationMember, renameOrganization, setMemberRole, type ActionResult } from "../actions";

type Role = { key: string; name: string };

function useAction() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const exec = (fn: () => Promise<ActionResult>, onOk?: () => void) =>
    startTransition(async () => {
      const r = await fn();
      if (r.ok) {
        toast.success(r.message);
        onOk?.();
        router.refresh();
      } else toast.error(r.error);
    });
  return { pending, exec };
}

export function AddMemberForm({ orgId, roles }: { orgId: string; roles: Role[] }) {
  const { pending, exec } = useAction();
  const [email, setEmail] = useState("");
  const [roleKey, setRoleKey] = useState(roles.find((r) => r.key === "owner")?.key ?? roles[0]?.key ?? "");

  return (
    <form
      className="flex flex-col gap-3 sm:flex-row sm:items-end"
      onSubmit={(e) => {
        e.preventDefault();
        exec(() => addOrganizationMember({ orgId, email, roleKey }), () => setEmail(""));
      }}
    >
      <Field className="flex-1">
        <FieldLabel htmlFor="add-email">Email of an existing account</FieldLabel>
        <Input id="add-email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="person@example.com" />
      </Field>
      <Field className="sm:w-48">
        <FieldLabel htmlFor="add-role">Role</FieldLabel>
        <Dropdown
          id="add-role"
          className="w-full"
          value={roleKey}
          onChange={setRoleKey}
          options={roles.map((r) => ({ value: r.key, label: r.name }))}
        />
      </Field>
      <Button type="submit" disabled={pending || !email}>
        {pending ? "Adding…" : "Add member"}
      </Button>
    </form>
  );
}

export function MemberRoleSelect({ orgId, membershipId, current, roles }: { orgId: string; membershipId: string; current: string; roles: Role[] }) {
  const role = useOptimisticAction(current);
  return (
    <Dropdown
      aria-label="Role"
      className="w-44"
      value={role.value}
      placeholder={current || "No role"}
      disabled={role.pending}
      onChange={(roleKey) => role.change(roleKey, () => setMemberRole({ orgId, membershipId, roleKey }))}
      options={roles.map((r) => ({ value: r.key, label: r.name }))}
    />
  );
}

export function RenameOrganizationForm({ orgId, name }: { orgId: string; name: string }) {
  const { pending, exec } = useAction();
  const [value, setValue] = useState(name);
  return (
    <form
      className="flex gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        exec(() => renameOrganization({ orgId, name: value }));
      }}
    >
      <Input aria-label="Organization name" value={value} onChange={(e) => setValue(e.target.value)} className="max-w-xs" />
      <Button type="submit" variant="outline" disabled={pending || value.trim() === name || value.trim().length < 2}>
        Rename
      </Button>
    </form>
  );
}

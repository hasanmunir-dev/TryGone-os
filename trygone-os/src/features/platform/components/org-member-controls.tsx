"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, FieldLabel } from "@/components/ui/field";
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

const selectClass = "h-8 rounded-lg border border-input bg-background px-2 text-sm disabled:opacity-50";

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
        <select id="add-role" className={selectClass} value={roleKey} onChange={(e) => setRoleKey(e.target.value)}>
          {roles.map((r) => (
            <option key={r.key} value={r.key}>
              {r.name}
            </option>
          ))}
        </select>
      </Field>
      <Button type="submit" disabled={pending || !email}>
        {pending ? "Adding…" : "Add member"}
      </Button>
    </form>
  );
}

export function MemberRoleSelect({ orgId, membershipId, current, roles }: { orgId: string; membershipId: string; current: string; roles: Role[] }) {
  const { pending, exec } = useAction();
  return (
    <select
      aria-label="Role"
      className={selectClass}
      value={current}
      disabled={pending}
      onChange={(e) => {
        const roleKey = e.target.value;
        exec(() => setMemberRole({ orgId, membershipId, roleKey }));
      }}
    >
      {!roles.some((r) => r.key === current) ? <option value={current}>{current || "No role"}</option> : null}
      {roles.map((r) => (
        <option key={r.key} value={r.key}>
          {r.name}
        </option>
      ))}
    </select>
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

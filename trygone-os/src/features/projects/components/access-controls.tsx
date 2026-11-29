"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { ConfirmButton } from "@/components/forms/confirm-button";
import { Dropdown, toOptions } from "@/components/forms/dropdown";
import { useOptimisticAction } from "@/hooks/use-optimistic-action";
import { useServerAction } from "@/hooks/use-server-action";
import {
  addProjectMembers,
  removeProjectMember,
  removeProjectRoleAccess,
  setProjectMemberRole,
  setProjectRoleAccess,
} from "../actions";
import { PROJECT_ROLES } from "../meta";

export function AddPeopleForm({
  projectId,
  organizationId,
  candidates,
}: {
  projectId: string;
  organizationId: string;
  candidates: { userId: string; name: string; roles: string; isExternal: boolean }[];
}) {
  const { pending, run } = useServerAction();
  const [selected, setSelected] = useState<string[]>([]);
  const [role, setRole] = useState("member");
  const includesClient = candidates.some((c) => c.isExternal && selected.includes(c.userId));
  const invalidLead = includesClient && role === "lead";
  const clientNote = includesClient && role === "member";

  if (!candidates.length) {
    return <p className="text-sm text-muted-foreground">Everyone in the organization is already on this project.</p>;
  }

  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        run(
          () => addProjectMembers({ projectId, organizationId, userIds: selected, role }),
          () => setSelected([]),
        );
      }}
    >
      <fieldset>
        <legend className="mb-1.5 text-sm font-medium">Add people</legend>
        <div className="grid max-h-48 gap-1.5 overflow-y-auto rounded-lg border p-3 sm:grid-cols-2">
          {candidates.map((c) => (
            <label key={c.userId} className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="accent-primary"
                checked={selected.includes(c.userId)}
                onChange={(e) =>
                  setSelected((ids) => (e.target.checked ? [...ids, c.userId] : ids.filter((id) => id !== c.userId)))
                }
              />
              <span className="min-w-0 truncate">
                {c.name} <span className="text-muted-foreground">· {c.roles || "no role"}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="flex flex-wrap items-center gap-2">
        <Dropdown aria-label="Project access" value={role} onChange={setRole} options={toOptions(PROJECT_ROLES)} />
        <Button type="submit" disabled={pending || !selected.length || invalidLead}>
          {pending ? "Adding…" : `Add ${selected.length || ""}`.trim()}
        </Button>
        {invalidLead ? <span className="text-sm text-destructive">A client can&apos;t lead a project.</span> : null}
        {clientNote ? <span className="text-sm text-muted-foreground">Clients are added as viewers.</span> : null}
      </div>
    </form>
  );
}

export function MemberAccess({
  projectId,
  userId,
  name,
  role,
  isClient,
}: {
  projectId: string;
  userId: string;
  name: string;
  role: string;
  isClient: boolean;
}) {
  const access = useOptimisticAction(role);
  return (
    <div className="flex items-center justify-end gap-2">
      {isClient ? (
        <span className="text-sm text-muted-foreground">Views and comments</span>
      ) : (
        <Dropdown
          aria-label={`Access of ${name}`}
          value={access.value}
          disabled={access.pending}
          onChange={(next) => access.change(next, () => setProjectMemberRole({ projectId, userId, role: next }))}
          options={toOptions(PROJECT_ROLES)}
        />
      )}
      <ConfirmButton
        variant="ghost"
        size="xs"
        title={`Remove ${name} from this project?`}
        description="They stay in the organization."
        confirmLabel="Remove"
        action={() => removeProjectMember({ projectId, userId })}
      >
        Remove
      </ConfirmButton>
    </div>
  );
}

/** One row per organization role: no access, view, or edit. */
export function RoleAccess({
  projectId,
  organizationId,
  roleId,
  name,
  access,
  isClient,
}: {
  projectId: string;
  organizationId: string;
  roleId: string;
  name: string;
  access: string;
  isClient: boolean;
}) {
  const grant = useOptimisticAction(access);
  return (
    <Dropdown
      aria-label={`Project access for the ${name} role`}
      className="w-full sm:w-80"
      value={grant.value}
      disabled={grant.pending}
      onChange={(next) =>
        grant.change(next, () =>
          next
            ? setProjectRoleAccess({ projectId, organizationId, roleId, access: next })
            : removeProjectRoleAccess({ projectId, roleId }),
        )
      }
      options={[
        { value: "", label: "Not added through this role" },
        { value: "viewer", label: "Everyone with it can view and comment" },
        ...(isClient ? [] : [{ value: "member", label: "Everyone with it can create and edit tasks" }]),
      ]}
    />
  );
}

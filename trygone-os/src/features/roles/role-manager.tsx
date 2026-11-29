import { PlusIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { ConfirmButton } from "@/components/forms/confirm-button";
import { FormDialog, type FieldSpec } from "@/components/forms/form-dialog";
import type { MyOrganization } from "@/lib/auth/dal";
import { deleteRole, saveRole } from "./actions";

type Role = {
  id: string;
  key: string;
  name: string;
  description: string | null;
  grants_all: boolean;
  is_system: boolean;
  is_external: boolean;
};

const isAdmin = (r: Role) => r.is_system && r.key === "admin";

/** Create, edit and delete roles. The database refuses permissions you don't hold. */
export function RoleManager({
  org,
  roles,
  grants,
  catalog,
}: {
  org: MyOrganization;
  roles: Role[];
  grants: string[];
  catalog: { key: string; domain: string; description: string }[];
}) {
  const held = new Set(org.permissions);
  const fields: FieldSpec[] = [
    { name: "name", label: "Role name", required: true, maxLength: 60, placeholder: "Team lead" },
    { name: "description", label: "Description (optional)", maxLength: 300 },
    {
      name: "permissions",
      label: "Permissions",
      type: "checklist",
      hint: "Greyed-out permissions are ones you don't hold, so you can't change them.",
      options: catalog.map((p) => ({
        value: p.key,
        label: p.description,
        group: p.domain,
        disabled: !org.isOwner && !held.has(p.key),
      })),
    },
  ];
  const permissionsOf = (roleId: string) =>
    grants.filter((g) => g.startsWith(`${roleId}:`)).map((g) => g.slice(roleId.length + 1));

  return (
    <div className="space-y-3 rounded-lg border bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-serif text-xl">Manage roles</h2>
        <FormDialog
          label="New role"
          size="sm"
          icon={<PlusIcon />}
          title="New role"
          fields={fields}
          action={saveRole.bind(null, { orgSlug: org.slug })}
          submitLabel="Create role"
        />
      </div>
      <ul className="divide-y">
        {roles.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center gap-2 py-2">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium">
                {r.name}
                {!r.is_system ? (
                  <Badge variant="secondary" className="ml-2">
                    Custom
                  </Badge>
                ) : null}
              </p>
              <p className="text-xs text-muted-foreground">
                {r.grants_all || isAdmin(r)
                  ? "Always has every permission."
                  : r.is_external
                    ? "External: sees only the projects they are added to."
                    : (r.description ?? `${permissionsOf(r.id).length} permissions`)}
              </p>
            </div>
            {!r.grants_all && !r.is_external && !isAdmin(r) ? (
              <FormDialog
                label="Edit"
                size="xs"
                variant="outline"
                title={`Edit ${r.name}`}
                description="Changes apply to everyone who has this role."
                fields={fields}
                initial={{ name: r.name, description: r.description ?? "", permissions: permissionsOf(r.id) }}
                action={saveRole.bind(null, { orgSlug: org.slug, roleId: r.id })}
              />
            ) : null}
            {!r.is_system ? (
              <ConfirmButton
                size="xs"
                variant="ghost"
                title={`Delete the ${r.name} role?`}
                description="Only possible when nobody has it."
                confirmLabel="Delete"
                action={deleteRole.bind(null, { orgSlug: org.slug, roleId: r.id })}
              >
                Delete
              </ConfirmButton>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}

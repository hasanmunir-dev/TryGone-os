"use client";

import { useState } from "react";
import { CircleAlertIcon, MailCheckIcon, SendIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { CopyButton } from "@/components/forms/copy-button";
import { Dropdown } from "@/components/forms/dropdown";
import { Textarea } from "@/components/forms/native";
import { useServerAction } from "@/hooks/use-server-action";
import { inviteMembers, type InviteOutcome } from "../actions";
import type { RoleOption } from "../queries";

export function InviteForm({
  orgSlug,
  roles,
  projects,
  defaultRoleKey,
  defaultProjectId,
  defaultEmail,
}: {
  orgSlug: string;
  roles: RoleOption[];
  projects: { id: string; key: string; name: string }[];
  defaultRoleKey?: string;
  defaultProjectId?: string;
  defaultEmail?: string;
}) {
  const grantable = roles.filter((r) => r.grantable);
  const initialRole =
    grantable.find((r) => r.key === defaultRoleKey) ?? grantable.find((r) => r.key === "employee") ?? grantable[0];

  const { pending, run } = useServerAction();
  const [emails, setEmails] = useState(defaultEmail ?? "");
  const [roleId, setRoleId] = useState(initialRole?.id ?? "");
  const [message, setMessage] = useState("");
  const [projectIds, setProjectIds] = useState<string[]>(
    defaultProjectId && projects.some((p) => p.id === defaultProjectId) ? [defaultProjectId] : [],
  );
  const [projectAccess, setProjectAccess] = useState<"viewer" | "member">("viewer");
  const [sendEmail, setSendEmail] = useState(true);
  const [outcomes, setOutcomes] = useState<InviteOutcome[]>([]);

  const isClient = roles.find((r) => r.id === roleId)?.isExternal ?? false;

  return (
    <div className="space-y-5">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          run(
            () =>
              inviteMembers({
                orgSlug,
                emails,
                roleId,
                message,
                projectIds,
                projectAccess: isClient ? "viewer" : projectAccess,
                sendEmail,
              }),
            (result) => {
              setOutcomes(result ?? []);
              // Keep only the addresses that still need attention.
              setEmails((result ?? []).filter((o) => !o.link).map((o) => o.email).join(", "));
            },
          );
        }}
      >
        <FieldGroup>
          <Field>
            <FieldLabel htmlFor="invite-emails">Email addresses</FieldLabel>
            <Textarea
              id="invite-emails"
              required
              value={emails}
              onChange={(e) => setEmails(e.target.value)}
              placeholder="one@example.com, two@example.com"
              className="min-h-16"
            />
            <FieldDescription>Separate several with commas or new lines (up to 20).</FieldDescription>
          </Field>
          <Field>
            <FieldLabel htmlFor="invite-role">Role</FieldLabel>
            <Dropdown
              id="invite-role"
              className="w-full sm:w-64"
              value={roleId}
              onChange={setRoleId}
              options={grantable.map((r) => ({ value: r.id, label: r.name }))}
            />
            {isClient ? (
              <FieldDescription>
                Clients see only the projects you add them to. They can view tasks, comment and join the discussion.
              </FieldDescription>
            ) : null}
          </Field>
          {projects.length ? (
            <Field>
              <FieldLabel>Add to projects</FieldLabel>
              <div className="grid max-h-40 gap-1.5 overflow-y-auto rounded-lg border p-3 sm:grid-cols-2">
                {projects.map((p) => (
                  <label key={p.id} className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      className="accent-primary"
                      checked={projectIds.includes(p.id)}
                      onChange={(e) =>
                        setProjectIds((ids) => (e.target.checked ? [...ids, p.id] : ids.filter((id) => id !== p.id)))
                      }
                    />
                    <span className="truncate">
                      {p.name} <span className="text-muted-foreground">({p.key})</span>
                    </span>
                  </label>
                ))}
              </div>
              {projectIds.length && !isClient ? (
                <label className="flex items-center gap-2 text-sm">
                  Project access
                  <Dropdown
                    aria-label="Project access"
                    value={projectAccess}
                    onChange={(next) => setProjectAccess(next as "viewer" | "member")}
                    options={[
                      { value: "viewer", label: "Can view and comment" },
                      { value: "member", label: "Can create and edit tasks" },
                    ]}
                  />
                </label>
              ) : null}
              {isClient && !projectIds.length ? (
                <FieldDescription className="text-destructive">
                  Without a project, this client will see an empty workspace.
                </FieldDescription>
              ) : null}
            </Field>
          ) : null}
          <Field>
            <FieldLabel htmlFor="invite-message">Personal message (optional)</FieldLabel>
            <Textarea id="invite-message" maxLength={500} value={message} onChange={(e) => setMessage(e.target.value)} />
          </Field>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" className="accent-primary" checked={sendEmail} onChange={(e) => setSendEmail(e.target.checked)} />
            Email the invitation (you can always copy the link afterwards)
          </label>
          <div>
            <Button type="submit" disabled={pending || !emails.trim() || !roleId}>
              <SendIcon data-icon="inline-start" />
              {pending ? "Inviting…" : sendEmail ? "Send invitations" : "Create invite links"}
            </Button>
          </div>
        </FieldGroup>
      </form>

      {outcomes.length ? <InviteResults outcomes={outcomes} /> : null}
    </div>
  );
}

export function InviteResults({ outcomes }: { outcomes: InviteOutcome[] }) {
  return (
    <div className="space-y-2" aria-live="polite">
      <p className="text-sm font-medium">Result</p>
      <ul className="divide-y rounded-lg border">
        {outcomes.map((o) => (
          <li key={o.email} className="space-y-2 p-3">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              {o.problem ? <CircleAlertIcon className="size-4 text-destructive" /> : <MailCheckIcon className="size-4 text-primary" />}
              <span className="font-medium">{o.email}</span>
              <span className="text-muted-foreground">
                {!o.link ? "not invited" : o.emailed ? "invitation emailed" : "link created, not emailed"}
              </span>
            </div>
            {o.problem ? <p className="text-sm text-destructive">{o.problem}</p> : null}
            {o.link ? (
              <div className="flex items-center gap-2">
                <input
                  readOnly
                  value={o.link}
                  aria-label={`Invitation link for ${o.email}`}
                  onFocus={(e) => e.target.select()}
                  className="h-7 min-w-0 flex-1 rounded-md border bg-muted/50 px-2 font-mono text-xs"
                />
                <CopyButton value={o.link} />
              </div>
            ) : null}
          </li>
        ))}
      </ul>
      <p className="text-xs text-muted-foreground">
        Links are shown only now. Each works once, and only for the invited email address.
      </p>
    </div>
  );
}

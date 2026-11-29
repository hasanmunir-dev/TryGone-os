"use client";

import { useState } from "react";
import { LinkIcon, SendIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmButton } from "@/components/forms/confirm-button";
import { Dropdown } from "@/components/forms/dropdown";
import { useOptimisticAction } from "@/hooks/use-optimistic-action";
import { useServerAction } from "@/hooks/use-server-action";
import { changeMemberRole, removeMember, resendInvitation, revokeInvitation, type InviteOutcome } from "../actions";
import type { RoleOption } from "../queries";
import { InviteResults } from "./invite-form";

export function MemberRoleSelect({
  orgSlug,
  membershipId,
  current,
  roles,
  label,
}: {
  orgSlug: string;
  membershipId: string;
  current: string;
  roles: RoleOption[];
  label: string;
}) {
  const role = useOptimisticAction(current);
  const currentRole = roles.find((r) => r.id === current);
  const locked = currentRole ? !currentRole.grantable : false;

  return (
    <Dropdown
      aria-label={`Role of ${label}`}
      className="w-44"
      value={role.value}
      placeholder="No role"
      disabled={role.pending || locked}
      onChange={(roleId) => role.change(roleId, () => changeMemberRole({ orgSlug, membershipId, roleId }))}
      options={roles.map((r) => ({ value: r.id, label: r.name, disabled: !r.grantable }))}
    />
  );
}

export function RemoveMemberButton({ orgSlug, membershipId, email }: { orgSlug: string; membershipId: string; email: string }) {
  return (
    <ConfirmButton
      variant="ghost"
      size="xs"
      title={`Remove ${email}?`}
      description="They lose access to this organization and its projects immediately. Their account is unaffected."
      confirmLabel="Remove"
      action={() => removeMember({ orgSlug, membershipId })}
    >
      Remove
    </ConfirmButton>
  );
}

export function InvitationActions({ orgSlug, invitationId, email }: { orgSlug: string; invitationId: string; email: string }) {
  const { pending, run } = useServerAction();
  const [outcome, setOutcome] = useState<InviteOutcome | null>(null);

  const renew = (sendEmail: boolean) =>
    run(
      () => resendInvitation({ orgSlug, invitationId, sendEmail }),
      (data) => setOutcome(data ?? null),
    );

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap justify-end gap-1">
        <Button variant="outline" size="xs" disabled={pending} onClick={() => renew(true)}>
          <SendIcon /> Resend email
        </Button>
        <Button variant="outline" size="xs" disabled={pending} onClick={() => renew(false)} title="Replaces any earlier link">
          <LinkIcon /> New link
        </Button>
        <ConfirmButton
          variant="ghost"
          size="xs"
          title={`Revoke the invitation for ${email}?`}
          description="The link stops working. You can invite them again later."
          confirmLabel="Revoke"
          action={() => revokeInvitation({ orgSlug, invitationId })}
        >
          Revoke
        </ConfirmButton>
      </div>
      {outcome ? (
        <div className="text-left whitespace-normal">
          <InviteResults outcomes={[outcome]} />
        </div>
      ) : null}
    </div>
  );
}

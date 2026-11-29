"use client";

import { useRouter } from "next/navigation";
import { ConfirmButton } from "@/components/forms/confirm-button";
import type { ActionResult } from "@/lib/action-result";

/** Delete a team, then go back to the list. */
export function DeleteAndLeave({
  action,
  name,
  backTo,
}: {
  action: () => Promise<ActionResult<unknown>>;
  name: string;
  backTo: string;
}) {
  const router = useRouter();
  return (
    <ConfirmButton
      variant="destructive"
      title={`Delete ${name}?`}
      description="Projects shared with this team stop being shared through it. Nobody leaves the organization."
      confirmLabel="Delete team"
      action={action}
      onDone={() => router.push(backTo)}
    >
      Delete
    </ConfirmButton>
  );
}

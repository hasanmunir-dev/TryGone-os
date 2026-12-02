"use client";

import { useRouter } from "next/navigation";
import { ArchiveIcon, EyeIcon, EyeOffIcon, LockIcon, LockOpenIcon, Trash2Icon } from "lucide-react";
import { ConfirmButton } from "@/components/forms/confirm-button";
import { ActionButton } from "@/components/forms/action-button";
import { deleteListing, setAvailability, setListingStatus } from "../actions";

export function ListingActions({
  orgSlug,
  id,
  status,
  availability,
  hasApplications,
}: {
  orgSlug: string;
  id: string;
  status: string;
  availability: string;
  hasApplications: boolean;
}) {
  const router = useRouter();
  const ctx = { orgSlug, id };
  return (
    <div className="flex flex-wrap gap-2">
      {status !== "published" ? (
        <ActionButton size="sm" action={() => setListingStatus(ctx, "published")}>
          <EyeIcon data-icon="inline-start" /> Publish
        </ActionButton>
      ) : (
        <ActionButton size="sm" variant="outline" action={() => setListingStatus(ctx, "draft")}>
          <EyeOffIcon data-icon="inline-start" /> Unpublish
        </ActionButton>
      )}
      {availability === "open" ? (
        <ActionButton size="sm" variant="outline" action={() => setAvailability(ctx, "closed")}>
          <LockIcon data-icon="inline-start" /> Close applications
        </ActionButton>
      ) : (
        <ActionButton size="sm" variant="outline" action={() => setAvailability(ctx, "open")}>
          <LockOpenIcon data-icon="inline-start" /> Reopen applications
        </ActionButton>
      )}
      {status !== "archived" ? (
        <ActionButton size="sm" variant="outline" action={() => setListingStatus(ctx, "archived")}>
          <ArchiveIcon data-icon="inline-start" /> Archive
        </ActionButton>
      ) : null}
      {hasApplications ? null : (
        <ConfirmButton
          size="sm"
          variant="outline"
          title="Delete this listing?"
          description="It is removed for good. Listings that have applications can only be archived."
          confirmLabel="Delete"
          onDone={() => router.refresh()}
          action={() => deleteListing(ctx)}
          redirectTo={`/o/${orgSlug}/opportunities`}
        >
          <Trash2Icon data-icon="inline-start" /> Delete
        </ConfirmButton>
      )}
    </div>
  );
}

"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dropdown } from "@/components/forms/dropdown";
import { Textarea } from "@/components/forms/native";
import { ConfirmButton } from "@/components/forms/confirm-button";
import { useServerAction } from "@/hooks/use-server-action";
import { deleteApplication, saveApplicationNotes, setApplicationStatus } from "../actions";
import { APPLICATION_STATUSES, KIND_CONFIG, type ListingKind } from "../kinds";

export function ApplicationControls({
  orgSlug,
  id,
  kind,
  status,
  notes,
}: {
  orgSlug: string;
  id: string;
  kind: ListingKind;
  status: string;
  notes: string;
}) {
  const { pending, run } = useServerAction();
  const [draft, setDraft] = useState(notes);
  const labels = KIND_CONFIG[kind].statusLabels;

  return (
    <div className="space-y-5">
      <div>
        <label className="mb-1.5 block text-sm font-medium" htmlFor="app-status">
          Status
        </label>
        <Dropdown
          id="app-status"
          className="w-full"
          value={status}
          disabled={pending}
          onChange={(next) => next !== status && run(() => setApplicationStatus({ orgSlug, id }, next))}
          options={APPLICATION_STATUSES.map((s) => ({ value: s, label: labels[s] }))}
        />
      </div>
      <div>
        <label className="mb-1.5 block text-sm font-medium" htmlFor="app-notes">
          Internal notes
        </label>
        <Textarea id="app-notes" maxLength={4000} value={draft} onChange={(e) => setDraft(e.target.value)} />
        <p className="mt-1 text-xs text-muted-foreground">Only your team sees these. The applicant never does.</p>
        <Button
          type="button"
          size="sm"
          className="mt-2"
          disabled={pending || draft === notes}
          onClick={() => run(() => saveApplicationNotes({ orgSlug, id }, { notes: draft }))}
        >
          Save notes
        </Button>
      </div>
      <ConfirmButton
        variant="outline"
        size="sm"
        title="Delete this application?"
        description="The applicant's details and their CV in Google Drive are removed for good."
        confirmLabel="Delete"
        redirectTo={`/o/${orgSlug}/opportunities/applications`}
        action={() => deleteApplication({ orgSlug, id })}
      >
        Delete application
      </ConfirmButton>
    </div>
  );
}

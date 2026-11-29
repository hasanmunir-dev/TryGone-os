"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { CopyButton } from "@/components/forms/copy-button";
import { useServerAction } from "@/hooks/use-server-action";
import { slugify } from "@/features/organizations/slug";
import { approveAccessRequest, type Approval } from "@/features/platform/actions";

/** Approve a request: create the organization and invite the requester as its owner. */
export function ApproveRequest({ requestId, name, email }: { requestId: string; name: string; email: string }) {
  const router = useRouter();
  const { pending, run } = useServerAction();
  const [open, setOpen] = useState(false);
  const [organization, setOrganization] = useState(name);
  const [slug, setSlug] = useState(() => slugify(name));
  const [done, setDone] = useState<Approval | null>(null);

  const close = () => {
    setOpen(false);
    // The request leaves the pending list only once the link has been seen.
    if (done) router.refresh();
  };

  return (
    <>
      <Button size="sm" onClick={() => setOpen(true)}>
        Approve
      </Button>
      <Dialog open={open} onOpenChange={(o) => (o ? setOpen(true) : !pending && close())}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{done ? "Organization created" : `Approve ${name}`}</DialogTitle>
            <DialogDescription>
              {done
                ? done.emailed
                  ? `The invitation was emailed to ${email}. You can also share this link.`
                  : `The invitation email didn't go out. Send this link to ${email}.`
                : `${email} will be invited as the Owner.`}
            </DialogDescription>
          </DialogHeader>
          {done ? (
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <input
                  readOnly
                  value={done.link}
                  aria-label="Invitation link"
                  onFocus={(e) => e.target.select()}
                  className="h-8 min-w-0 flex-1 rounded-md border bg-muted/50 px-2 font-mono text-xs"
                />
                <CopyButton value={done.link} />
              </div>
              <p className="text-xs text-muted-foreground">The link works once and expires in 14 days.</p>
              <Button className="w-full" onClick={close}>
                Done
              </Button>
            </div>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                run(
                  () => approveAccessRequest({ requestId, name: organization, slug }),
                  (data) => setDone(data ?? null),
                );
              }}
            >
              <FieldGroup>
                <Field>
                  <FieldLabel htmlFor={`n-${requestId}`}>Organization name</FieldLabel>
                  <Input id={`n-${requestId}`} required value={organization} onChange={(e) => setOrganization(e.target.value)} />
                </Field>
                <Field>
                  <FieldLabel htmlFor={`s-${requestId}`}>Workspace address</FieldLabel>
                  <Input id={`s-${requestId}`} required value={slug} onChange={(e) => setSlug(e.target.value.toLowerCase())} />
                  <FieldDescription>Used in the web address. It can&apos;t be changed later.</FieldDescription>
                </Field>
                <Button type="submit" disabled={pending || organization.trim().length < 2 || !slug}>
                  {pending ? "Creating…" : "Create and invite"}
                </Button>
              </FieldGroup>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

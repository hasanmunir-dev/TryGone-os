"use client";

import { useState, type ComponentProps, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useServerAction } from "@/hooks/use-server-action";
import type { ActionResult } from "@/lib/action-result";

/** A button that asks for confirmation, then runs a Server Action. */
export function ConfirmButton({
  action,
  title,
  description,
  confirmLabel,
  onDone,
  redirectTo,
  children,
  ...props
}: ComponentProps<typeof Button> & {
  action: () => Promise<ActionResult<unknown>>;
  title: string;
  description: ReactNode;
  confirmLabel: string;
  onDone?: () => void;
  /** Where to go once it worked, for pages the person can no longer use. */
  redirectTo?: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const { pending, run } = useServerAction();

  return (
    <>
      <Button type="button" onClick={() => setOpen(true)} {...props}>
        {children}
      </Button>
      <Dialog open={open} onOpenChange={(o) => !pending && setOpen(o)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>{description}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose render={<Button variant="ghost" disabled={pending} />}>Cancel</DialogClose>
            <Button
              variant="destructive"
              disabled={pending}
              onClick={() =>
                run(action, () => {
                  setOpen(false);
                  onDone?.();
                  if (redirectTo) router.push(redirectTo);
                })
              }
            >
              {pending ? "Working…" : confirmLabel}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

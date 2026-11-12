"use client";

import { useState, useTransition, type ComponentProps, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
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
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import type { ActionResult } from "../actions";

type Payload = Record<string, string>;

/**
 * A button that runs a platform-admin Server Action after confirmation.
 * Optionally asks for one text field (a reason, or a typed confirmation),
 * which is merged into the payload under `field.name`.
 */
export function AdminActionButton({
  action,
  payload,
  label,
  title,
  description,
  confirmLabel,
  destructive,
  field,
  variant = "outline",
  size = "sm",
  icon,
}: {
  action: (input: never) => Promise<ActionResult>;
  payload: Payload;
  label: string;
  title: string;
  description: ReactNode;
  confirmLabel?: string;
  destructive?: boolean;
  field?: { name: string; label: string; placeholder?: string; hint?: string; mustEqual?: string };
  variant?: ComponentProps<typeof Button>["variant"];
  size?: ComponentProps<typeof Button>["size"];
  icon?: ReactNode;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState("");
  const [pending, startTransition] = useTransition();

  const blocked = Boolean(field && (field.mustEqual ? value.trim() !== field.mustEqual : value.trim().length < 3));

  function confirm() {
    startTransition(async () => {
      const input = { ...payload, ...(field ? { [field.name]: value } : {}) };
      const result = await (action as (i: Payload) => Promise<ActionResult>)(input);
      if (result.ok) {
        toast.success(result.message);
        setOpen(false);
        setValue("");
        router.refresh();
      } else {
        toast.error(result.error);
      }
    });
  }

  return (
    <>
      <Button variant={destructive && variant === "outline" ? "destructive" : variant} size={size} onClick={() => setOpen(true)}>
        {icon}
        {label}
      </Button>
      <Dialog open={open} onOpenChange={(o) => !pending && setOpen(o)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>{description}</DialogDescription>
          </DialogHeader>
          {field ? (
            <Field>
              <FieldLabel htmlFor={`f-${field.name}`}>{field.label}</FieldLabel>
              <Input
                id={`f-${field.name}`}
                value={value}
                placeholder={field.placeholder}
                onChange={(e) => setValue(e.target.value)}
                autoFocus
                autoComplete="off"
              />
              {field.hint ? <FieldDescription>{field.hint}</FieldDescription> : null}
            </Field>
          ) : null}
          <DialogFooter>
            <DialogClose render={<Button variant="ghost" disabled={pending} />}>Cancel</DialogClose>
            <Button variant={destructive ? "destructive" : "default"} disabled={pending || blocked} onClick={confirm}>
              {pending ? "Working…" : (confirmLabel ?? label)}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

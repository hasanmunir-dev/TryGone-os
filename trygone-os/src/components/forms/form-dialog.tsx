"use client";

import { useId, useState, type ComponentProps, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { DatePicker } from "@/components/forms/date-picker";
import { Dropdown } from "@/components/forms/dropdown";
import { Textarea } from "@/components/forms/native";
import { useServerAction } from "@/hooks/use-server-action";
import type { ActionResult } from "@/lib/action-result";
import type { FormValues } from "@/lib/form-values";

export type FieldSpec = {
  name: string;
  label: string;
  type?: "text" | "textarea" | "date" | "time" | "number" | "select" | "checkbox" | "checklist";
  options?: { value: string; label: string; disabled?: boolean; group?: string }[];
  required?: boolean;
  placeholder?: string;
  hint?: string;
  maxLength?: number;
  step?: string;
};

const blank = (fields: FieldSpec[], initial: FormValues = {}): FormValues =>
  Object.fromEntries(
    fields.map((f) => [
      f.name,
      initial[f.name] ??
        (f.type === "checklist" ? [] : f.type === "select" ? (f.options?.[0]?.value ?? "") : ""),
    ]),
  );

/**
 * A button that opens a form in a dialog and sends the values to a Server
 * Action. Pass the action already bound to its context from the server:
 * action={saveThing.bind(null, { orgSlug, id })}.
 */
export function FormDialog({
  label,
  title,
  description,
  fields,
  initial,
  action,
  submitLabel = "Save",
  variant,
  size,
  icon,
  navigate,
}: {
  label: ReactNode;
  title: string;
  description?: ReactNode;
  fields: FieldSpec[];
  initial?: FormValues;
  action: (values: FormValues) => Promise<ActionResult<unknown>>;
  submitLabel?: string;
  variant?: ComponentProps<typeof Button>["variant"];
  size?: ComponentProps<typeof Button>["size"];
  icon?: ReactNode;
  /** Go to `data.href` returned by the action. */
  navigate?: boolean;
}) {
  const router = useRouter();
  const id = useId();
  const { pending, run } = useServerAction();
  const [open, setOpen] = useState(false);
  const [values, setValues] = useState<FormValues>(() => blank(fields, initial));
  const set = (name: string, value: string | string[]) => setValues((v) => ({ ...v, [name]: value }));
  const missing = fields.some((f) => f.required && !String(values[f.name] ?? "").trim());

  return (
    <>
      <Button
        type="button"
        variant={variant}
        size={size}
        onClick={() => {
          setValues(blank(fields, initial)); // start from the latest saved values
          setOpen(true);
        }}
      >
        {icon}
        {label}
      </Button>
      <Dialog open={open} onOpenChange={(o) => !pending && setOpen(o)}>
        <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            {description ? <DialogDescription>{description}</DialogDescription> : null}
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              run(
                () => action(values),
                (data) => {
                  setOpen(false);
                  const href = (data as { href?: string } | undefined)?.href;
                  if (navigate && href) router.push(href);
                },
              );
            }}
          >
            <FieldGroup>
              {fields.map((f) => {
                const fieldId = `${id}-${f.name}`;
                const value = values[f.name];
                if (f.type === "checkbox") {
                  return (
                    <label key={f.name} className="flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        className="accent-primary"
                        checked={value === "on"}
                        onChange={(e) => set(f.name, e.target.checked ? "on" : "")}
                      />
                      {f.label}
                    </label>
                  );
                }
                if (f.type === "checklist") {
                  const selected = Array.isArray(value) ? value : [];
                  return (
                    <fieldset key={f.name}>
                      <legend className="mb-1.5 text-sm font-medium">{f.label}</legend>
                      <div className="max-h-56 space-y-1.5 overflow-y-auto rounded-lg border p-3">
                        {f.options?.map((o, i) => (
                          <div key={o.value}>
                            {o.group && o.group !== f.options?.[i - 1]?.group ? (
                              <p className="pt-1 pb-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                                {o.group}
                              </p>
                            ) : null}
                            <label className="flex items-start gap-2 text-sm">
                              <input
                                type="checkbox"
                                className="mt-0.5 accent-primary"
                                disabled={o.disabled}
                                checked={selected.includes(o.value)}
                                onChange={(e) =>
                                  set(
                                    f.name,
                                    e.target.checked ? [...selected, o.value] : selected.filter((x) => x !== o.value),
                                  )
                                }
                              />
                              <span className={o.disabled ? "text-muted-foreground" : undefined}>{o.label}</span>
                            </label>
                          </div>
                        ))}
                        {!f.options?.length ? <p className="text-sm text-muted-foreground">Nothing to choose.</p> : null}
                      </div>
                      {f.hint ? <p className="mt-1.5 text-sm text-muted-foreground">{f.hint}</p> : null}
                    </fieldset>
                  );
                }
                const common = {
                  id: fieldId,
                  required: f.required,
                  value: String(value ?? ""),
                  onChange: (e: { target: { value: string } }) => set(f.name, e.target.value),
                };
                return (
                  <Field key={f.name}>
                    <FieldLabel htmlFor={fieldId}>{f.label}</FieldLabel>
                    {f.type === "textarea" ? (
                      <Textarea {...common} placeholder={f.placeholder} maxLength={f.maxLength} className="min-h-28" />
                    ) : f.type === "date" ? (
                      <DatePicker id={fieldId} value={String(value ?? "")} onChange={(next) => set(f.name, next)} />
                    ) : f.type === "select" ? (
                      <Dropdown
                        id={fieldId}
                        className="w-full"
                        value={String(value ?? "")}
                        onChange={(next) => set(f.name, next)}
                        options={f.options ?? []}
                        placeholder="Choose…"
                      />
                    ) : (
                      <Input
                        {...common}
                        type={f.type ?? "text"}
                        placeholder={f.placeholder}
                        maxLength={f.maxLength}
                        step={f.step}
                      />
                    )}
                    {f.hint ? <FieldDescription>{f.hint}</FieldDescription> : null}
                  </Field>
                );
              })}
              <Button type="submit" disabled={pending || missing}>
                {pending ? "Saving…" : submitLabel}
              </Button>
            </FieldGroup>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}

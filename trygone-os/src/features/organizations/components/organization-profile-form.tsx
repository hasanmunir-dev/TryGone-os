"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { z } from "zod";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/client";
import { organizationChanged } from "@/lib/data/invalidate";

const schema = z.object({
  name: z.string().trim().min(2, "Use at least 2 characters").max(120),
  website: z.union([z.literal(""), z.url("Enter a full URL, like https://trygone.com")]),
  timezone: z.string().trim().min(1).max(64),
});

type Values = z.infer<typeof schema>;

/**
 * Direct Supabase write from the browser. Authorization is RLS:
 * "organizations: org.manage updates" and "organization_settings: org.manage
 * updates". Without org.manage the update matches zero rows.
 */
export function OrganizationProfileForm({
  organizationId,
  orgSlug,
  initial,
  canEdit,
}: {
  organizationId: string;
  orgSlug: string;
  initial: Values;
  canEdit: boolean;
}) {
  const router = useRouter();
  const [values, setValues] = useState(initial);
  const [errors, setErrors] = useState<Partial<Record<keyof Values, string[]>>>({});
  const [pending, startTransition] = useTransition();

  const set = (key: keyof Values) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setValues((v) => ({ ...v, [key]: e.target.value }));

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const parsed = schema.safeParse(values);
    if (!parsed.success) {
      setErrors(z.flattenError(parsed.error).fieldErrors);
      return;
    }
    setErrors({});
    startTransition(async () => {
      const supabase = createClient();
      const [org, settings] = await Promise.all([
        supabase
          .from("organizations")
          .update({ name: parsed.data.name, website: parsed.data.website || null })
          .eq("id", organizationId)
          .select("id"),
        supabase
          .from("organization_settings")
          .update({ timezone: parsed.data.timezone })
          .eq("organization_id", organizationId)
          .select("organization_id"),
      ]);
      if (org.error || settings.error) {
        toast.error("Couldn't save changes", { description: (org.error ?? settings.error)?.message });
        return;
      }
      if (!org.data?.length) {
        toast.error("You don't have permission to edit this organization.");
        return;
      }
      await organizationChanged(orgSlug); // expire the server cache for this org
      toast.success("Organization updated");
      router.refresh();
    });
  }

  return (
    <form onSubmit={onSubmit} noValidate>
      <fieldset disabled={!canEdit || pending}>
        <FieldGroup>
          <Field data-invalid={Boolean(errors.name)}>
            <FieldLabel htmlFor="org-name">Name</FieldLabel>
            <Input id="org-name" value={values.name} onChange={set("name")} aria-invalid={Boolean(errors.name)} />
            <FieldError errors={errors.name?.map((message) => ({ message }))} />
          </Field>
          <Field data-invalid={Boolean(errors.website)}>
            <FieldLabel htmlFor="org-website">Website</FieldLabel>
            <Input id="org-website" type="url" placeholder="https://" value={values.website} onChange={set("website")} />
            <FieldError errors={errors.website?.map((message) => ({ message }))} />
          </Field>
          <Field>
            <FieldLabel htmlFor="org-tz">Time zone</FieldLabel>
            <Input id="org-tz" list="tz-list" value={values.timezone} onChange={set("timezone")} />
            <datalist id="tz-list">
              {(typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("timeZone") : []).map((tz) => (
                <option key={tz} value={tz} />
              ))}
            </datalist>
            <FieldDescription>Used for reminders, attendance days and reports.</FieldDescription>
          </Field>
          {canEdit ? (
            <div>
              <Button type="submit" disabled={pending}>
                {pending ? "Saving…" : "Save changes"}
              </Button>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">Only members with the org.manage permission can edit these.</p>
          )}
        </FieldGroup>
      </fieldset>
    </form>
  );
}

"use client";

import { useActionState, useState, useSyncExternalStore } from "react";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { FormStatus, toFieldErrors } from "@/components/forms/form-status";
import { SubmitButton } from "@/components/forms/submit-button";
import { createOrganization, type CreateOrganizationState } from "../actions";
import { slugify } from "../slug";

const noopSubscribe = () => () => {};
const browserTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

export function CreateOrganizationForm({ askName, appHost }: { askName: boolean; appHost: string }) {
  const [state, action] = useActionState<CreateOrganizationState, FormData>(createOrganization, {});
  const [name, setName] = useState(state.values?.name ?? "");
  const [slug, setSlug] = useState(state.values?.slug ?? "");
  const [slugEdited, setSlugEdited] = useState(false);
  const timeZone = useSyncExternalStore(noopSubscribe, browserTimeZone, () => "UTC");

  return (
    <form action={action} noValidate>
      <input type="hidden" name="timezone" value={timeZone} />
      <FieldGroup>
        <FormStatus error={state.error} />
        {askName ? (
          <Field data-invalid={Boolean(state.fieldErrors?.fullName)}>
            <FieldLabel htmlFor="fullName">Your name</FieldLabel>
            <Input id="fullName" name="fullName" autoComplete="name" defaultValue={state.values?.fullName} />
            <FieldError errors={toFieldErrors(state.fieldErrors?.fullName)} />
          </Field>
        ) : null}
        <Field data-invalid={Boolean(state.fieldErrors?.name)}>
          <FieldLabel htmlFor="name">Organization name</FieldLabel>
          <Input
            id="name"
            name="name"
            required
            placeholder="TryGone Academy"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (!slugEdited) setSlug(slugify(e.target.value));
            }}
            aria-invalid={Boolean(state.fieldErrors?.name)}
          />
          <FieldError errors={toFieldErrors(state.fieldErrors?.name)} />
        </Field>
        <Field data-invalid={Boolean(state.fieldErrors?.slug)}>
          <FieldLabel htmlFor="slug">Workspace address</FieldLabel>
          <div className="flex items-center rounded-lg border border-input bg-background focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50">
            <span className="pl-2.5 text-sm whitespace-nowrap text-muted-foreground">{appHost}/o/</span>
            <Input
              id="slug"
              name="slug"
              required
              value={slug}
              onChange={(e) => {
                setSlugEdited(true);
                setSlug(e.target.value.toLowerCase());
              }}
              className="border-0 pl-0.5 shadow-none focus-visible:ring-0"
              aria-invalid={Boolean(state.fieldErrors?.slug)}
            />
          </div>
          <FieldDescription>Lowercase letters, numbers and hyphens. You can&apos;t change it later.</FieldDescription>
          <FieldError errors={toFieldErrors(state.fieldErrors?.slug)} />
        </Field>
        <SubmitButton size="lg" className="w-full" pendingLabel="Creating…">
          Create organization
        </SubmitButton>
      </FieldGroup>
    </form>
  );
}

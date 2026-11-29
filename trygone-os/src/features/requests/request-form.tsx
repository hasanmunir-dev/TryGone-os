"use client";

import { useActionState, useState } from "react";
import { CircleCheckIcon } from "lucide-react";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Dropdown } from "@/components/forms/dropdown";
import { FormStatus, toFieldErrors } from "@/components/forms/form-status";
import { Textarea } from "@/components/forms/native";
import { SubmitButton } from "@/components/forms/submit-button";
import { submitAccessRequest, type RequestFormState } from "./actions";
import { TEAM_SIZES } from "./meta";

const FIELDS = [
  { name: "organizationName", label: "Organization name", autoComplete: "organization", required: true },
  { name: "contactName", label: "Your name", autoComplete: "name", required: true },
  { name: "email", label: "Work email", type: "email", autoComplete: "email", required: true },
  { name: "phone", label: "Phone (optional)", type: "tel", autoComplete: "tel" },
  { name: "website", label: "Website (optional)", autoComplete: "url" },
] as const;

export function RequestAccessForm() {
  const [state, action] = useActionState<RequestFormState, FormData>(submitAccessRequest, {});
  const [teamSize, setTeamSize] = useState("");

  if (state.sent) {
    return (
      <div className="space-y-3 rounded-xl border bg-card p-8 text-center" role="status">
        <CircleCheckIcon className="mx-auto size-8 text-primary" />
        <h2 className="text-2xl">Request received</h2>
        <p className="text-sm text-muted-foreground">
          We&apos;ll review it and email you. If it&apos;s approved, the email contains your invitation.
        </p>
      </div>
    );
  }

  return (
    <form action={action} noValidate className="rounded-xl border bg-card p-6">
      <FieldGroup>
        <FormStatus error={state.error} />
        {FIELDS.map((field) => (
          <Field key={field.name} data-invalid={Boolean(state.fieldErrors?.[field.name])}>
            <FieldLabel htmlFor={field.name}>{field.label}</FieldLabel>
            <Input
              id={field.name}
              name={field.name}
              type={"type" in field ? field.type : "text"}
              autoComplete={field.autoComplete}
              required={"required" in field}
              defaultValue={state.values?.[field.name]}
              aria-invalid={Boolean(state.fieldErrors?.[field.name])}
            />
            <FieldError errors={toFieldErrors(state.fieldErrors?.[field.name])} />
          </Field>
        ))}
        <Field>
          <FieldLabel htmlFor="teamSize">Team size (optional)</FieldLabel>
          <input type="hidden" name="teamSize" value={teamSize} />
          <Dropdown
            id="teamSize"
            className="w-full"
            value={teamSize}
            onChange={setTeamSize}
            placeholder="Choose"
            options={TEAM_SIZES.map((size) => ({ value: size, label: `${size} people` }))}
          />
        </Field>
        <Field data-invalid={Boolean(state.fieldErrors?.message)}>
          <FieldLabel htmlFor="message">What do you want to use it for? (optional)</FieldLabel>
          <Textarea id="message" name="message" maxLength={2000} defaultValue={state.values?.message} />
          <FieldError errors={toFieldErrors(state.fieldErrors?.message)} />
        </Field>
        {/* Honeypot: hidden from people and screen readers. */}
        <div aria-hidden className="absolute -left-[9999px]">
          <label>
            Leave this empty
            <input type="text" name="company_url" tabIndex={-1} autoComplete="off" />
          </label>
        </div>
        <SubmitButton size="lg" className="w-full" pendingLabel="Sending…">
          Send request
        </SubmitButton>
        <p className="text-xs text-muted-foreground">We use these details only to review your request and contact you.</p>
      </FieldGroup>
    </form>
  );
}

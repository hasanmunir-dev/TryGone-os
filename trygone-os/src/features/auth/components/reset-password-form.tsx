"use client";

import { useActionState } from "react";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { FormStatus, toFieldErrors } from "@/components/forms/form-status";
import { SubmitButton } from "@/components/forms/submit-button";
import { updatePassword, type AuthFormState } from "../actions";

export function ResetPasswordForm() {
  const [state, action] = useActionState<AuthFormState, FormData>(updatePassword, {});

  return (
    <form action={action} noValidate>
      <FieldGroup>
        <FormStatus error={state.error} />
        <Field data-invalid={Boolean(state.fieldErrors?.password)}>
          <FieldLabel htmlFor="password">New password</FieldLabel>
          <Input id="password" name="password" type="password" autoComplete="new-password" required minLength={8} aria-invalid={Boolean(state.fieldErrors?.password)} />
          <FieldDescription>At least 8 characters.</FieldDescription>
          <FieldError errors={toFieldErrors(state.fieldErrors?.password)} />
        </Field>
        <Field data-invalid={Boolean(state.fieldErrors?.confirm)}>
          <FieldLabel htmlFor="confirm">Confirm new password</FieldLabel>
          <Input id="confirm" name="confirm" type="password" autoComplete="new-password" required aria-invalid={Boolean(state.fieldErrors?.confirm)} />
          <FieldError errors={toFieldErrors(state.fieldErrors?.confirm)} />
        </Field>
        <SubmitButton size="lg" className="w-full" pendingLabel="Saving…">
          Save password
        </SubmitButton>
      </FieldGroup>
    </form>
  );
}

"use client";

import { useActionState } from "react";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { FormStatus, toFieldErrors } from "@/components/forms/form-status";
import { SubmitButton } from "@/components/forms/submit-button";
import { requestPasswordReset, type AuthFormState } from "../actions";

export function ForgotPasswordForm() {
  const [state, action] = useActionState<AuthFormState, FormData>(requestPasswordReset, {});

  return (
    <form action={action} noValidate>
      <FieldGroup>
        <FormStatus error={state.error} message={state.message} />
        <Field data-invalid={Boolean(state.fieldErrors?.email)}>
          <FieldLabel htmlFor="email">Email</FieldLabel>
          <Input id="email" name="email" type="email" autoComplete="email" required aria-invalid={Boolean(state.fieldErrors?.email)} />
          <FieldError errors={toFieldErrors(state.fieldErrors?.email)} />
        </Field>
        <SubmitButton size="lg" className="w-full" pendingLabel="Sending…">
          Send reset link
        </SubmitButton>
      </FieldGroup>
    </form>
  );
}

"use client";

import { useActionState } from "react";
import { useSearchParams } from "next/navigation";
import { MailCheckIcon } from "lucide-react";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { FormStatus, toFieldErrors } from "@/components/forms/form-status";
import { SubmitButton } from "@/components/forms/submit-button";
import { signUp, type AuthFormState } from "../actions";

export function SignupForm() {
  const next = useSearchParams().get("next") ?? "/onboarding";
  const [state, action] = useActionState<AuthFormState, FormData>(signUp, {});

  if (state.message) {
    return (
      <div className="space-y-3 rounded-lg border bg-card p-6 text-center">
        <MailCheckIcon className="mx-auto size-8 text-primary" />
        <h2 className="font-serif text-2xl">Check your inbox</h2>
        <p className="text-sm text-muted-foreground">{state.message}</p>
        <p className="text-xs text-muted-foreground">Nothing after a few minutes? Check spam, or sign up again to resend.</p>
      </div>
    );
  }

  return (
    <form action={action} noValidate>
      <input type="hidden" name="next" value={next} />
      <FieldGroup>
        <FormStatus error={state.error} />
        <Field data-invalid={Boolean(state.fieldErrors?.fullName)}>
          <FieldLabel htmlFor="fullName">Full name</FieldLabel>
          <Input id="fullName" name="fullName" autoComplete="name" required aria-invalid={Boolean(state.fieldErrors?.fullName)} />
          <FieldError errors={toFieldErrors(state.fieldErrors?.fullName)} />
        </Field>
        <Field data-invalid={Boolean(state.fieldErrors?.email)}>
          <FieldLabel htmlFor="email">Work email</FieldLabel>
          <Input id="email" name="email" type="email" autoComplete="email" required aria-invalid={Boolean(state.fieldErrors?.email)} />
          <FieldError errors={toFieldErrors(state.fieldErrors?.email)} />
        </Field>
        <Field data-invalid={Boolean(state.fieldErrors?.password)}>
          <FieldLabel htmlFor="password">Password</FieldLabel>
          <Input id="password" name="password" type="password" autoComplete="new-password" required minLength={8} aria-invalid={Boolean(state.fieldErrors?.password)} />
          <FieldDescription>At least 8 characters.</FieldDescription>
          <FieldError errors={toFieldErrors(state.fieldErrors?.password)} />
        </Field>
        <SubmitButton size="lg" className="w-full" pendingLabel="Creating account…">
          Create account
        </SubmitButton>
      </FieldGroup>
    </form>
  );
}

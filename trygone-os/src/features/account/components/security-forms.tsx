"use client";

import { useActionState, useTransition } from "react";
import { LogOutIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ActionButton } from "@/components/forms/action-button";
import { FormStatus, toFieldErrors } from "@/components/forms/form-status";
import { SubmitButton } from "@/components/forms/submit-button";
import { signOut, type AuthFormState } from "@/features/auth/actions";
import { changePassword, signOutOtherDevices } from "../actions";

const FIELDS = [
  { name: "current", label: "Current password", autoComplete: "current-password" },
  { name: "password", label: "New password", autoComplete: "new-password", hint: "At least 8 characters." },
  { name: "confirm", label: "Confirm new password", autoComplete: "new-password" },
];

export function ChangePasswordForm() {
  const [state, action] = useActionState<AuthFormState, FormData>(changePassword, {});

  return (
    // A successful change empties the form.
    <form action={action} noValidate className="max-w-sm">
      <FieldGroup>
        <FormStatus error={state.error} message={state.message} />
        {FIELDS.map(({ name, label, autoComplete, hint }) => (
          <Field key={name} data-invalid={Boolean(state.fieldErrors?.[name])}>
            <FieldLabel htmlFor={name}>{label}</FieldLabel>
            <Input
              id={name}
              name={name}
              type="password"
              autoComplete={autoComplete}
              required
              aria-invalid={Boolean(state.fieldErrors?.[name])}
            />
            {hint ? <FieldDescription>{hint}</FieldDescription> : null}
            <FieldError errors={toFieldErrors(state.fieldErrors?.[name])} />
          </Field>
        ))}
        <div>
          <SubmitButton pendingLabel="Saving…">Change password</SubmitButton>
        </div>
      </FieldGroup>
    </form>
  );
}

export function SessionButtons() {
  const [pending, startTransition] = useTransition();
  return (
    <div className="flex flex-wrap gap-2">
      <ActionButton variant="outline" action={signOutOtherDevices}>
        Sign out of other devices
      </ActionButton>
      <Button variant="ghost" disabled={pending} onClick={() => startTransition(() => signOut())}>
        <LogOutIcon data-icon="inline-start" /> {pending ? "Signing out…" : "Sign out"}
      </Button>
    </div>
  );
}

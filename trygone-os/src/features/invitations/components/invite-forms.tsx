"use client";

import { useActionState } from "react";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { FormStatus, toFieldErrors } from "@/components/forms/form-status";
import { SubmitButton } from "@/components/forms/submit-button";
import { acceptInvitation, createInvitedAccount, emailSignInLink, type InviteFormState } from "../actions";

export function AcceptInvitationForm({ token, organizationName }: { token: string; organizationName: string }) {
  const [state, action] = useActionState<InviteFormState, FormData>(acceptInvitation, {});
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="token" value={token} />
      <FormStatus error={state.error} />
      <SubmitButton size="lg" className="w-full" pendingLabel="Joining…">
        Join {organizationName}
      </SubmitButton>
    </form>
  );
}

export function CreateInvitedAccountForm({ token, email }: { token: string; email: string }) {
  const [state, action] = useActionState<InviteFormState, FormData>(createInvitedAccount, {});
  if (state.message) return <FormStatus message={state.message} />;

  return (
    <form action={action} noValidate>
      <input type="hidden" name="token" value={token} />
      <FieldGroup>
        <FormStatus error={state.error} />
        <Field>
          <FieldLabel htmlFor="invite-email">Email</FieldLabel>
          <Input id="invite-email" type="email" value={email} readOnly disabled />
        </Field>
        <Field data-invalid={Boolean(state.fieldErrors?.fullName)}>
          <FieldLabel htmlFor="fullName">Full name</FieldLabel>
          <Input id="fullName" name="fullName" autoComplete="name" required />
          <FieldError errors={toFieldErrors(state.fieldErrors?.fullName)} />
        </Field>
        <Field data-invalid={Boolean(state.fieldErrors?.password)}>
          <FieldLabel htmlFor="password">Password</FieldLabel>
          <Input id="password" name="password" type="password" autoComplete="new-password" required minLength={8} />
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

export function EmailSignInLinkForm({ token }: { token: string }) {
  const [state, action] = useActionState<InviteFormState, FormData>(emailSignInLink, {});
  if (state.message) return <FormStatus message={state.message} />;

  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="token" value={token} />
      <FormStatus error={state.error} />
      <SubmitButton variant="outline" size="lg" className="w-full" pendingLabel="Sending…">
        Email me a sign-in link
      </SubmitButton>
    </form>
  );
}

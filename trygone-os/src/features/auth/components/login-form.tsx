"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";
import { Button } from "@/components/ui/button";
import { FormStatus, toFieldErrors } from "@/components/forms/form-status";
import { SubmitButton } from "@/components/forms/submit-button";
import { sendSignInCode, signInWithPassword, verifySignInCode, type AuthFormState } from "../actions";

const ERROR_MESSAGES: Record<string, string> = {
  otp_expired: "That link has expired. Request a new one.",
  invalid_link: "That link isn't valid any more. Request a new one.",
};

export function LoginForm() {
  const searchParams = useSearchParams();
  const next = searchParams.get("next") ?? "/";
  const linkError = ERROR_MESSAGES[searchParams.get("error") ?? ""];
  const [codeFormKey, setCodeFormKey] = useState(0);

  return (
    <Tabs defaultValue="password" className="gap-5">
      <TabsList className="w-full">
        <TabsTrigger value="password">Password</TabsTrigger>
        <TabsTrigger value="code">Email code</TabsTrigger>
      </TabsList>
      <TabsContent value="password">
        <PasswordForm next={next} initialError={linkError} />
      </TabsContent>
      <TabsContent value="code">
        <CodeForm key={codeFormKey} next={next} onReset={() => setCodeFormKey((k) => k + 1)} />
      </TabsContent>
    </Tabs>
  );
}

function PasswordForm({ next, initialError }: { next: string; initialError?: string }) {
  const [state, action] = useActionState<AuthFormState, FormData>(signInWithPassword, { error: initialError });

  return (
    <form action={action} noValidate>
      <input type="hidden" name="next" value={next} />
      <FieldGroup>
        <FormStatus error={state.error} />
        <Field data-invalid={Boolean(state.fieldErrors?.email)}>
          <FieldLabel htmlFor="email">Email</FieldLabel>
          <Input id="email" name="email" type="email" autoComplete="email" required defaultValue={state.email} aria-invalid={Boolean(state.fieldErrors?.email)} />
          <FieldError errors={toFieldErrors(state.fieldErrors?.email)} />
        </Field>
        <Field data-invalid={Boolean(state.fieldErrors?.password)}>
          <div className="flex items-center justify-between">
            <FieldLabel htmlFor="password">Password</FieldLabel>
            <Link href="/forgot-password" className="text-sm text-accent-foreground underline-offset-4 hover:underline">
              Forgot password?
            </Link>
          </div>
          <Input id="password" name="password" type="password" autoComplete="current-password" required aria-invalid={Boolean(state.fieldErrors?.password)} />
          <FieldError errors={toFieldErrors(state.fieldErrors?.password)} />
        </Field>
        <SubmitButton size="lg" className="w-full" pendingLabel="Signing in…">
          Sign in
        </SubmitButton>
      </FieldGroup>
    </form>
  );
}

function CodeForm({ next, onReset }: { next: string; onReset: () => void }) {
  const [sendState, sendAction] = useActionState<AuthFormState, FormData>(sendSignInCode, { step: "email" });
  const [verifyState, verifyAction] = useActionState<AuthFormState, FormData>(verifySignInCode, {});
  const [code, setCode] = useState("");

  const email = sendState.email ?? "";

  if (sendState.step !== "code") {
    return (
      <form action={sendAction} noValidate>
        <FieldGroup>
          <FormStatus error={sendState.error} />
          <Field data-invalid={Boolean(sendState.fieldErrors?.email)}>
            <FieldLabel htmlFor="code-email">Email</FieldLabel>
            <Input id="code-email" name="email" type="email" autoComplete="email" required defaultValue={email} />
            <FieldError errors={toFieldErrors(sendState.fieldErrors?.email)} />
          </Field>
          <SubmitButton size="lg" className="w-full" pendingLabel="Sending…">
            Email me a code
          </SubmitButton>
        </FieldGroup>
      </form>
    );
  }

  return (
    <form action={verifyAction} noValidate>
      <input type="hidden" name="email" value={email} />
      <input type="hidden" name="next" value={next} />
      <input type="hidden" name="token" value={code} />
      <FieldGroup>
        <FormStatus error={verifyState.error} message={verifyState.error ? undefined : sendState.message} />
        <Field data-invalid={Boolean(verifyState.fieldErrors?.token)}>
          <FieldLabel htmlFor="otp">Code sent to {email}</FieldLabel>
          <InputOTP id="otp" maxLength={6} value={code} onChange={setCode} autoComplete="one-time-code" autoFocus>
            <InputOTPGroup>
              {Array.from({ length: 6 }, (_, i) => (
                <InputOTPSlot key={i} index={i} />
              ))}
            </InputOTPGroup>
          </InputOTP>
          <FieldError errors={toFieldErrors(verifyState.fieldErrors?.token)} />
        </Field>
        <SubmitButton size="lg" className="w-full" disabled={code.length < 6} pendingLabel="Checking…">
          Sign in
        </SubmitButton>
        <Button type="button" variant="ghost" onClick={onReset}>
          Use a different email
        </Button>
      </FieldGroup>
    </form>
  );
}

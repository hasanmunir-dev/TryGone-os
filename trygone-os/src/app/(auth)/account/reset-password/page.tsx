import type { Metadata } from "next";
import { AuthHeading } from "@/features/auth/components/auth-heading";
import { ResetPasswordForm } from "@/features/auth/components/reset-password-form";

export const metadata: Metadata = { title: "Choose a new password" };

// Reached from the reset email via /auth/confirm, which signs the user in
// first. proxy.ts sends signed-out visitors to /login.
export default function ResetPasswordPage() {
  return (
    <>
      <AuthHeading title="Choose a new password" description="You'll stay signed in on this device." />
      <ResetPasswordForm />
    </>
  );
}

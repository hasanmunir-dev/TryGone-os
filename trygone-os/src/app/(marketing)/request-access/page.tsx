import type { Metadata } from "next";
import Link from "next/link";
import { CheckList, Eyebrow } from "@/features/marketing/content";
import { RequestAccessForm } from "@/features/requests/request-form";

export const metadata: Metadata = {
  title: "Request access",
  description: "Ask for a TryGone OS workspace for your organization.",
};

export default function RequestAccessPage() {
  return (
    <section className="container-page grid gap-12 py-16 lg:grid-cols-2 lg:py-20">
      <div className="space-y-5">
        <Eyebrow>Request access</Eyebrow>
        <h1 className="text-headline">Tell us about your organization.</h1>
        <p className="max-w-lg text-lede text-muted-foreground">
          We set up each workspace ourselves, so every organization on TryGone OS is one we know.
        </p>
        <CheckList
          items={[
            "We review your request",
            "If approved, you receive an invitation as your organization's owner",
            "You invite your team and your clients",
          ]}
        />
        <p className="text-sm text-muted-foreground">
          Already invited? Open the link in your invitation email, or{" "}
          <Link href="/login" className="font-medium text-primary underline underline-offset-4">
            sign in
          </Link>
          .
        </p>
      </div>
      <RequestAccessForm />
    </section>
  );
}

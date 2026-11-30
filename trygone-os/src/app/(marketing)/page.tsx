import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRightIcon } from "lucide-react";
import { VerifyForm } from "@/features/certificates/components/verify-form";
import { BoardIllustration, CallToAction, Eyebrow, HeroActions, MODULES } from "@/features/marketing/content";

export const metadata: Metadata = {
  title: { absolute: "TryGone OS · Projects, people and clients in one workspace" },
  description:
    "TryGone OS gives your organization projects, messages, teams and HR in one place, with a view-only portal for your clients.",
};

const STEPS = [
  { title: "Request access", text: "Tell us who you are and what your organization does." },
  { title: "Get your workspace", text: "Once approved, you receive an invitation as the owner of your organization." },
  { title: "Invite your people", text: "Add your team and your clients, each with the right role." },
  { title: "Run the work", text: "Plan projects, talk, track leave and attendance, and show clients their progress." },
];

export default function HomePage() {
  return (
    <>
      <section className="container-page grid items-center gap-12 py-16 lg:grid-cols-2 lg:py-24">
        <div className="space-y-6">
          <Eyebrow>For teams that deliver</Eyebrow>
          <h1 className="text-headline">Your projects, people and clients in one workspace.</h1>
          <p className="max-w-xl text-lede text-muted-foreground">
            TryGone OS brings planning, conversation and everyday HR together, and lets your clients follow their work
            without seeing your internal business.
          </p>
          <HeroActions />
        </div>
        <BoardIllustration />
      </section>

      <section className="border-y bg-card">
        <div className="container-page section-y space-y-10">
          <div className="max-w-2xl space-y-3">
            <Eyebrow>What&apos;s inside</Eyebrow>
            <h2 className="text-title">Everything your organization uses every day</h2>
          </div>
          <ul className="grid gap-px overflow-hidden rounded-xl border bg-border sm:grid-cols-2 lg:grid-cols-3">
            {MODULES.map(({ icon: Icon, name, summary }) => (
              <li key={name} className="reveal space-y-3 bg-card p-6">
                <Icon className="size-6 text-primary" aria-hidden />
                <h3 className="text-2xl">{name}</h3>
                <p className="text-sm text-muted-foreground">{summary}</p>
              </li>
            ))}
          </ul>
          <Link href="/features" className="inline-flex items-center gap-1.5 text-sm font-medium text-primary">
            <span className="link-underline">All features</span> <ArrowRightIcon className="size-4" />
          </Link>
        </div>
      </section>

      <section className="container-page section-y space-y-10">
        <div className="max-w-2xl space-y-3">
          <Eyebrow>How it works</Eyebrow>
          <h2 className="text-title">From request to running in four steps</h2>
        </div>
        <ol className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {STEPS.map((step, i) => (
            <li key={step.title} className="reveal space-y-2 border-t-2 border-primary pt-4">
              <p className="font-serif text-3xl text-primary" aria-hidden>
                {i + 1}
              </p>
              <h3 className="text-xl">{step.title}</h3>
              <p className="text-sm text-muted-foreground">{step.text}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="border-t bg-card">
        <div className="container-page section-y space-y-6">
          <div className="max-w-2xl space-y-3">
            <Eyebrow>Certificate verification</Eyebrow>
            <h2 className="text-title">Check a certificate</h2>
            <p className="text-muted-foreground">
              Enter its certificate ID to confirm it is genuine, then view or download it.
            </p>
          </div>
          <VerifyForm />
        </div>
      </section>

      <CallToAction />
    </>
  );
}

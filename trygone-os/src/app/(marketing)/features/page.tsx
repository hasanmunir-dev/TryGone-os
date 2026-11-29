import type { Metadata } from "next";
import { CallToAction, CheckList, Eyebrow, MODULES } from "@/features/marketing/content";

export const metadata: Metadata = {
  title: "Features",
  description: "Projects, messages, people and teams, HR, search and security in TryGone OS.",
};

export default function FeaturesPage() {
  return (
    <>
      <section className="container-page space-y-4 py-16 lg:py-20">
        <Eyebrow>Features</Eyebrow>
        <h1 className="max-w-3xl text-headline">One system instead of five tools.</h1>
        <p className="max-w-2xl text-lede text-muted-foreground">
          Each part works on its own and shares the same people, roles and permissions.
        </p>
      </section>
      <div className="border-t">
        {MODULES.map(({ icon: Icon, name, summary, points }, i) => (
          <section key={name} className={i % 2 ? "border-b bg-card" : "border-b"}>
            <div className="reveal container-page grid gap-8 py-12 md:grid-cols-2">
              <div className="space-y-3">
                <Icon className="size-7 text-primary" aria-hidden />
                <h2 className="text-title">{name}</h2>
                <p className="max-w-md text-muted-foreground">{summary}</p>
              </div>
              <div className="self-center">
                <CheckList items={points} />
              </div>
            </div>
          </section>
        ))}
      </div>
      <CallToAction />
    </>
  );
}

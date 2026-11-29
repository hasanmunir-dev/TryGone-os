import type { Metadata } from "next";
import { EyeIcon, EyeOffIcon } from "lucide-react";
import { BoardIllustration, CallToAction, CheckList, Eyebrow } from "@/features/marketing/content";

export const metadata: Metadata = {
  title: "For your clients",
  description: "Give clients a clear view of progress and a place to comment, while your internal work stays private.",
};

const SEES = [
  "The projects you add them to, and nothing else",
  "Tasks, their status, priority and due dates",
  "A progress bar for each project",
  "Comments and files you choose to share on tasks",
  "A discussion with your team on each project",
];

const NEVER = [
  "Who is working on a task",
  "Your staff's names or email addresses",
  "Internal comments and the team-only chat",
  "Your people, teams, HR records or settings",
];

export default function ForClientsPage() {
  return (
    <>
      <section className="container-page grid items-center gap-12 py-16 lg:grid-cols-2 lg:py-20">
        <div className="space-y-4">
          <Eyebrow>For your clients</Eyebrow>
          <h1 className="text-headline">Show the progress. Keep your business private.</h1>
          <p className="max-w-xl text-lede text-muted-foreground">
            Invite a client to a project. They can look and comment, but they can&apos;t change your work, and your team
            appears to them under your organization&apos;s name.
          </p>
        </div>
        <BoardIllustration />
      </section>
      <section className="border-y bg-card">
        <div className="container-page section-y grid gap-10 md:grid-cols-2">
          <div className="reveal space-y-4">
            <EyeIcon className="size-7 text-primary" aria-hidden />
            <h2 className="text-title">What a client sees</h2>
            <CheckList items={SEES} />
          </div>
          <div className="reveal space-y-4">
            <EyeOffIcon className="size-7 text-accent-foreground" aria-hidden />
            <h2 className="text-title">What a client never sees</h2>
            <ul className="space-y-2">
              {NEVER.map((item) => (
                <li key={item} className="flex gap-2 text-sm">
                  <span className="mt-2 size-1.5 shrink-0 rounded-full bg-clay" aria-hidden />
                  {item}
                </li>
              ))}
            </ul>
            <p className="text-sm text-muted-foreground">
              Anything your team types into a title, description, shared comment or file name is visible to the client.
            </p>
          </div>
        </div>
      </section>
      <CallToAction />
    </>
  );
}

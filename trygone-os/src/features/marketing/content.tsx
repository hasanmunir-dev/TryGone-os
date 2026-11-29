import Link from "next/link";
import type { ReactNode } from "react";
import {
  ArrowRightIcon,
  BriefcaseBusinessIcon,
  CheckIcon,
  FolderKanbanIcon,
  MessagesSquareIcon,
  SearchIcon,
  ShieldCheckIcon,
  Users2Icon,
  type LucideIcon,
} from "lucide-react";
import { buttonVariants } from "@/components/ui/button";

// Describe only what the product does today.

export const MODULES: { icon: LucideIcon; name: string; summary: string; points: string[] }[] = [
  {
    icon: FolderKanbanIcon,
    name: "Projects",
    summary: "Plan the work, give it to people and follow it to done.",
    points: [
      "Drag-and-drop boards and task lists",
      "Subtasks, priorities, due dates, labels and sprints",
      "Comments, file attachments and activity history",
      "Access by person, role or whole team",
    ],
  },
  {
    icon: MessagesSquareIcon,
    name: "Messages",
    summary: "Keep the conversation next to the work.",
    points: [
      "Public and private channels, groups and direct messages",
      "A team chat and a client discussion for every project",
      "Mentions, notifications and file sharing",
    ],
  },
  {
    icon: Users2Icon,
    name: "People and teams",
    summary: "Everyone gets exactly the access their job needs.",
    points: [
      "Invite by email or a single-use link",
      "Ready-made roles, plus your own custom roles",
      "Departments and teams with team leads",
    ],
  },
  {
    icon: BriefcaseBusinessIcon,
    name: "HR",
    summary: "The everyday people admin, without spreadsheets.",
    points: [
      "Check in and out, with HR corrections",
      "Leave requests, balances, approvals and holidays",
      "Employee details, employment records and performance reviews",
    ],
  },
  {
    icon: SearchIcon,
    name: "Search",
    summary: "Find a task, a person or a message in seconds.",
    points: ["Jump to a task by its number", "Results respect each person's access"],
  },
  {
    icon: ShieldCheckIcon,
    name: "Security",
    summary: "Access rules are enforced by the database, not just hidden on screen.",
    points: [
      "Joining is by invitation only",
      "Each organization's data is separated from every other",
      "Internal notes and staff names stay hidden from clients",
    ],
  },
];

export function Eyebrow({ children }: { children: ReactNode }) {
  return <p className="font-hand text-2xl text-accent-foreground">{children}</p>;
}

export function CheckList({ items }: { items: string[] }) {
  return (
    <ul className="space-y-2">
      {items.map((item) => (
        <li key={item} className="flex gap-2 text-sm">
          <CheckIcon className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
          {item}
        </li>
      ))}
    </ul>
  );
}

export function CallToAction() {
  return (
    <section className="bg-forest-deep text-ivory">
      <div className="container-page section-y flex flex-col items-start gap-6">
        <h2 className="max-w-3xl text-headline">Bring your team and your clients into one place.</h2>
        <p className="max-w-xl text-lede text-ivory/80">
          Tell us about your organization. We&apos;ll review your request and email you an invitation to your own workspace.
        </p>
        <Link
          href="/request-access"
          className="inline-flex h-11 items-center gap-2 rounded-lg bg-ivory px-5 text-sm font-semibold text-forest-deep hover:bg-paper"
        >
          Request access <ArrowRightIcon className="size-4" />
        </Link>
      </div>
    </section>
  );
}

export function HeroActions() {
  return (
    <div className="flex flex-wrap gap-3">
      <Link href="/request-access" className={buttonVariants({ size: "lg", className: "h-11 px-5" })}>
        Request access <ArrowRightIcon />
      </Link>
      <Link href="/features" className={buttonVariants({ size: "lg", variant: "outline", className: "h-11 border-input px-5" })}>
        See what it does
      </Link>
    </div>
  );
}

/** An illustration of a project board, drawn with the app's own styles. */
export function BoardIllustration() {
  const columns = [
    { name: "To do", color: "#74796F", cards: ["Write the launch plan", "Collect brand assets"] },
    { name: "In progress", color: "#C47759", cards: ["Design the landing page"] },
    { name: "Done", color: "#315B45", cards: ["Kick-off meeting", "Agree the scope"] },
  ];
  return (
    <figure className="rounded-2xl border bg-card p-4 shadow-sm">
      <div className="mb-3 flex items-center justify-between">
        <p className="font-serif text-xl">Website launch</p>
        <p className="text-xs text-muted-foreground">2 of 5 done</p>
      </div>
      <div className="mb-4 flex h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
        <div className="w-2/5 bg-primary" />
        <div className="w-1/5 bg-clay" />
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        {columns.map((column) => (
          <div key={column.name} className="rounded-lg bg-muted/60 p-2">
            <p className="flex items-center gap-1.5 px-1 pb-2 text-xs font-medium">
              <span className="size-2 rounded-full" style={{ backgroundColor: column.color }} />
              {column.name}
            </p>
            <ul className="space-y-2">
              {column.cards.map((card) => (
                <li key={card} className="rounded-md border bg-card p-2 text-xs leading-snug">
                  {card}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <figcaption className="sr-only">Example project board with three columns of tasks and a progress bar.</figcaption>
    </figure>
  );
}

"use client";

import { CheckCheckIcon, CheckIcon, ClockIcon } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

// The ticks under your own messages: sending, sent, delivered, seen. With
// several readers, "delivered" and "seen" mean all of them.

/** One other person's progress. user_id is null for staff, as clients see them. */
export type Receipt = {
  user_id: string | null;
  since: string | null;
  delivered_at: string | null;
  read_at: string | null;
};

const LABEL = { sent: "Sent", delivered: "Delivered", seen: "Seen" };

export function messageProgress(createdAt: string, receipts: Receipt[]) {
  const at = Date.parse(createdAt);
  // Only people who were already there when it was sent.
  const audience = receipts.filter((r) => !r.since || Date.parse(r.since) <= at);
  const reached = (time: string | null) => time !== null && Date.parse(time) >= at;
  const seen = audience.filter((r) => reached(r.read_at));
  const delivered = audience.filter((r) => !reached(r.read_at) && reached(r.delivered_at));
  const waiting = audience.filter((r) => !reached(r.read_at) && !reached(r.delivered_at));
  const status: keyof typeof LABEL = !audience.length || waiting.length ? "sent" : delivered.length ? "delivered" : "seen";
  return { status, seen, delivered, waiting };
}

export function SendingMark() {
  return (
    <span role="img" aria-label="Sending" title="Sending">
      <ClockIcon className="size-3" />
    </span>
  );
}

export function MessageStatus({
  createdAt,
  receipts,
  isGroup,
  names,
  unnamed,
}: {
  createdAt: string;
  /** Unknown until loaded. */
  receipts: Receipt[] | undefined;
  /** More than one reader is possible: the details list who. */
  isGroup: boolean;
  names: Map<string, string>;
  /** What to call readers whose names are hidden. */
  unnamed: string;
}) {
  const progress = messageProgress(createdAt, receipts ?? []);
  const { status } = progress;
  const Icon = status === "sent" ? CheckIcon : CheckCheckIcon;
  const icon = (
    <Icon
      aria-hidden
      // The bubble is dark in the light theme and light in the dark one.
      className={cn("size-3.5", status === "seen" && "text-sky-300 dark:text-sky-800")}
      strokeWidth={status === "seen" ? 2.75 : 2}
    />
  );

  const list = (title: string, people: Receipt[]) => {
    if (!people.length) return null;
    const hidden = people.filter((p) => !p.user_id).length;
    return (
      <div>
        <p className="mb-0.5 text-xs font-semibold text-muted-foreground">
          {title} ({people.length})
        </p>
        <ul className="text-sm">
          {people
            .filter((p) => p.user_id)
            .map((p) => (
              <li key={p.user_id} className="truncate">
                {names.get(p.user_id!) ?? "Someone"}
              </li>
            ))}
          {hidden ? (
            <li>
              {unnamed} × {hidden}
            </li>
          ) : null}
        </ul>
      </div>
    );
  };

  if (!isGroup) {
    return (
      <span role="img" aria-label={LABEL[status]} title={LABEL[status]} data-status={status}>
        {icon}
      </span>
    );
  }
  return (
    <Popover>
      <PopoverTrigger
        aria-label={`${LABEL[status]}. Message info`}
        title={LABEL[status]}
        data-status={status}
        className="rounded-sm"
      >
        {icon}
      </PopoverTrigger>
      <PopoverContent align="end" className="max-h-72 w-56 overflow-y-auto">
        {list("Seen by", progress.seen)}
        {list("Delivered to", progress.delivered)}
        {list("Not delivered yet", progress.waiting)}
        {!progress.seen.length && !progress.delivered.length && !progress.waiting.length ? (
          <p className="text-sm text-muted-foreground">Nobody else was here to receive it.</p>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}

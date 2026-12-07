"use client";

import { useEffect, useOptimistic, useRef, useTransition } from "react";
import { SearchIcon, XIcon } from "lucide-react";
import { Input } from "@/components/ui/input";
import { DatePicker } from "@/components/forms/date-picker";
import { Dropdown, type DropdownOption } from "@/components/forms/dropdown";
import { cn } from "@/lib/utils";
import { useUrlFilters, useUrlText, withReset } from "./use-url-filters";

// Filter controls. Each one reads its value from the URL (passed in by the
// server component) and writes it back the moment it changes: there is no
// "apply" button. `resets` names the page parameters of the lists it filters.

type Common = {
  /** URL parameter. */
  name: string;
  /** The value now in the URL. */
  value: string;
  label: string;
  resets?: string | string[];
  className?: string;
};

/** The chosen value shows at once, while the results are still loading. */
function useChoice({ name, value, resets = "page" }: Pick<Common, "name" | "value" | "resets">) {
  const { go, pending } = useUrlFilters();
  const [chosen, setChosen] = useOptimistic(value);
  const [saving, startTransition] = useTransition();
  const choose = (next: string) =>
    startTransition(() => {
      setChosen(next);
      go(withReset({ [name]: next }, resets));
    });
  return { chosen, choose, pending: pending || saving };
}

export function SearchFilter({ name = "q", value, label, resets = "page", className }: Omit<Common, "name"> & { name?: string }) {
  const { go, pending } = useUrlFilters();
  const { text: shown, setText, sent } = useUrlText(value);

  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  function type(text: string, delay = 300) {
    setText(text);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      sent(text.trim());
      go(withReset({ [name]: text.trim() }, resets));
    }, delay);
  }

  return (
    <form
      role="search"
      data-pending={pending || undefined}
      className={cn("relative w-full sm:w-64", className)}
      onSubmit={(e) => {
        e.preventDefault();
        type(shown, 0);
      }}
    >
      <SearchIcon aria-hidden className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
      <Input
        aria-label={label}
        placeholder={label}
        maxLength={100}
        value={shown}
        onChange={(e) => type(e.target.value)}
        className="bg-background px-8"
      />
      {shown ? (
        <button
          type="button"
          aria-label="Clear search"
          onClick={() => type("", 0)}
          className="absolute top-1/2 right-1.5 -translate-y-1/2 rounded p-1 text-muted-foreground hover:text-foreground"
        >
          <XIcon className="size-3.5" />
        </button>
      ) : null}
    </form>
  );
}

/** A dropdown. Its first option should have the value "" and mean "all". */
export function SelectFilter({ options, label, className, ...props }: Common & { options: DropdownOption[] }) {
  const { chosen, choose, pending } = useChoice(props);
  return (
    <div data-pending={pending || undefined} className="max-w-full">
      <Dropdown aria-label={label} value={chosen} onChange={choose} options={options} className={cn("w-44", className)} />
    </div>
  );
}

/** A row of pills, for a short list of choices. */
export function PillFilter({ options, label, className, ...props }: Common & { options: DropdownOption[] }) {
  const { chosen, choose, pending } = useChoice(props);
  return (
    <div role="group" aria-label={label} data-pending={pending || undefined} className={cn("flex flex-wrap gap-1.5", className)}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={o.value === chosen}
          onClick={() => choose(o.value)}
          className={cn(
            "rounded-full border px-3 py-1 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
            o.value === chosen ? "border-primary bg-primary/5 font-medium" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** A day, as YYYY-MM-DD. */
export function DateFilter({ label, className, ...props }: Common) {
  const { chosen, choose, pending } = useChoice(props);
  return (
    <div data-pending={pending || undefined}>
      <DatePicker aria-label={label} value={chosen} onChange={choose} className={cn("w-44", className)} />
    </div>
  );
}

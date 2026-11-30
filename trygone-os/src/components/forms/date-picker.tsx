"use client";

import { useState, type ChangeEvent } from "react";
import { CalendarIcon } from "lucide-react";
import type { DropdownProps } from "react-day-picker";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Dropdown } from "@/components/forms/dropdown";
import { cn } from "@/lib/utils";

// The app's date field: the shadcn Calendar in a popover, with the app's own
// dropdowns for month and year. Values are "YYYY-MM-DD", as in <input type="date">.

const two = (n: number) => String(n).padStart(2, "0");
const toText = (date: Date) => `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;

/** A calendar day in local time, so it never shifts with the time zone. */
function toDate(value: string | undefined) {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value ?? "");
  return match ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])) : undefined;
}

const shown = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" });

/** Month and year as the app's dropdown instead of the browser's. */
function CaptionDropdown({ options, value, onChange, "aria-label": label }: DropdownProps) {
  return (
    // Above the bar with the arrows, which spans the whole caption.
    <span className="relative z-10">
      <Dropdown
        size="sm"
        aria-label={label}
        value={String(value)}
        options={(options ?? []).map((o) => ({ value: String(o.value), label: o.label, disabled: o.disabled }))}
        onChange={(next) => onChange?.({ target: { value: next } } as ChangeEvent<HTMLSelectElement>)}
      />
    </span>
  );
}

export function DatePicker({
  value: controlled,
  defaultValue = "",
  onChange,
  name,
  id,
  min,
  max,
  disabled,
  placeholder = "Pick a date",
  className,
  "aria-label": label,
}: {
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
  /** Sends the value with a plain form. */
  name?: string;
  id?: string;
  min?: string;
  max?: string;
  disabled?: boolean;
  placeholder?: string;
  className?: string;
  "aria-label"?: string;
}) {
  const [own, setOwn] = useState(defaultValue);
  const value = controlled ?? own;
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState<Date>();
  const selected = toDate(value);
  const today = new Date();
  const first = toDate(min) ?? new Date(today.getFullYear() - 20, 0, 1);
  const last = toDate(max) ?? new Date(today.getFullYear() + 15, 11, 31);
  // A saved date outside the usual years stays reachable.
  const startMonth = selected && selected < first ? selected : first;
  const endMonth = selected && selected > last ? selected : last;
  const clamp = (date: Date) => (date < startMonth ? startMonth : date > endMonth ? endMonth : date);

  function choose(next: string) {
    setOwn(next);
    onChange?.(next);
    setOpen(false);
  }

  const outside = (date: Date) => {
    const text = toText(date);
    return Boolean((min && text < min) || (max && text > max));
  };

  return (
    <>
      {name ? <input type="hidden" name={name} value={value} /> : null}
      <Popover
        open={open}
        onOpenChange={(next) => {
          if (next) setMonth(clamp(selected ?? today));
          setOpen(next);
        }}
      >
        <PopoverTrigger
          render={
            <Button
              type="button"
              variant="outline"
              id={id}
              disabled={disabled}
              aria-label={label}
              data-value={value}
              className={cn("w-full justify-start bg-background font-normal", !selected && "text-muted-foreground", className)}
            />
          }
        >
          <CalendarIcon data-icon="inline-start" />
          {selected ? shown.format(selected) : placeholder}
        </PopoverTrigger>
        <PopoverContent align="start" className="w-auto gap-0 p-0">
          <Calendar
            mode="single"
            autoFocus
            captionLayout="dropdown"
            weekStartsOn={1}
            month={month}
            onMonthChange={setMonth}
            startMonth={startMonth}
            endMonth={endMonth}
            selected={selected}
            disabled={outside}
            onSelect={(date) => choose(date ? toText(date) : "")}
            components={{ Dropdown: CaptionDropdown }}
            // Room for the two dropdowns between the arrows.
            className="[--cell-size:--spacing(9)]"
          />
          <div className="flex justify-between border-t p-2">
            <Button type="button" variant="ghost" size="sm" disabled={!selected} onClick={() => choose("")}>
              Clear
            </Button>
            <Button type="button" variant="ghost" size="sm" disabled={outside(today)} onClick={() => choose(toText(today))}>
              Today
            </Button>
          </div>
        </PopoverContent>
      </Popover>
    </>
  );
}

"use client";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";

export type DropdownOption = { value: string; label: string; disabled?: boolean };

/** "Record of value → label" as dropdown options. */
export const toOptions = (record: Record<string, string>): DropdownOption[] =>
  Object.entries(record).map(([value, label]) => ({ value, label }));

/** The app's dropdown: the shadcn Select driven by a list of options. */
export function Dropdown({
  value,
  onChange,
  options,
  placeholder,
  disabled,
  className,
  size,
  ...trigger
}: {
  value: string;
  onChange: (value: string) => void;
  options: DropdownOption[];
  /** Shown when the value matches no option. */
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  size?: "sm" | "default";
  id?: string;
  "aria-label"?: string;
}) {
  const known = options.some((o) => o.value === value);
  return (
    <Select items={options} value={known ? value : null} onValueChange={(next) => onChange(next ?? "")} disabled={disabled}>
      <SelectTrigger size={size} className={cn("max-w-full bg-background", className)} {...trigger}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent
        alignItemWithTrigger={false}
        className="w-auto max-w-[min(28rem,calc(100vw-2rem))] min-w-(--anchor-width)"
      >
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value} disabled={o.disabled}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

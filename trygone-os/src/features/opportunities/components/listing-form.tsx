"use client";

import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { DatePicker } from "@/components/forms/date-picker";
import { Dropdown } from "@/components/forms/dropdown";
import { Textarea } from "@/components/forms/native";
import { useServerAction } from "@/hooks/use-server-action";
import type { FormValues } from "@/lib/form-values";
import { saveListing } from "../actions";
import { AVAILABILITIES, KIND_CONFIG, LISTING_KINDS, LISTING_STATUSES, type Field as FieldDef, type ListingKind } from "../kinds";
import { slugify } from "../validate";
import { cn } from "@/lib/utils";

/** The values a form starts with: each field's default, or what's saved. */
export function initialValues(kind: ListingKind, saved?: Record<string, unknown>): FormValues {
  const values: FormValues = {
    title: String(saved?.title ?? ""),
    slug: String(saved?.slug ?? ""),
    summary: String(saved?.summary ?? ""),
    status: String(saved?.status ?? "draft"),
    availability: String(saved?.availability ?? "open"),
  };
  for (const f of KIND_CONFIG[kind].listing) {
    const value = saved?.[f.key];
    values[f.key] = Array.isArray(value) ? value.join("\n") : value == null ? (saved ? "" : (f.default ?? "")) : String(value);
  }
  return values;
}

/**
 * Creates or edits a listing. The fields come from the kind (kinds.ts), so a
 * workshop asks for a date and seats while a career asks for responsibilities.
 */
export function ListingForm({
  orgSlug,
  listingId,
  kind: fixedKind,
  initialKind = "career",
  saved,
}: {
  orgSlug: string;
  listingId?: string;
  /** Set when editing: the kind can't change. */
  kind?: ListingKind;
  initialKind?: ListingKind;
  saved?: Record<string, unknown>;
}) {
  const router = useRouter();
  const id = useId();
  const { pending, run } = useServerAction();
  const [kind, setKind] = useState<ListingKind>(fixedKind ?? initialKind);
  const [values, setValues] = useState<FormValues>(() => initialValues(kind, saved));
  const [slugTouched, setSlugTouched] = useState(Boolean(saved));
  const config = KIND_CONFIG[kind];
  const set = (key: string, value: string) => setValues((v) => ({ ...v, [key]: value }));
  const text = (key: string) => String(values[key] ?? "");

  const chooseKind = (next: ListingKind) => {
    setKind(next);
    // Keep what was typed in the common fields; other fields start from the new kind's defaults.
    setValues((old) => ({ ...initialValues(next), title: old.title, slug: old.slug, summary: old.summary }));
  };

  const control = (f: FieldDef) => {
    const fieldId = `${id}-${f.key}`;
    if (f.type === "select") {
      return <Dropdown id={fieldId} className="w-full" value={text(f.key)} onChange={(v) => set(f.key, v)} options={f.options ?? []} placeholder="Choose…" />;
    }
    if (f.type === "date") return <DatePicker id={fieldId} value={text(f.key)} onChange={(v) => set(f.key, v)} />;
    if (f.type === "list") {
      return <Textarea id={fieldId} className="min-h-28" value={text(f.key)} onChange={(e) => set(f.key, e.target.value)} placeholder="One per line" />;
    }
    return (
      <Input
        id={fieldId}
        type={f.type === "number" ? "number" : "text"}
        min={f.min}
        max={f.type === "number" ? f.max : undefined}
        maxLength={f.type === "number" ? undefined : f.max}
        placeholder={f.placeholder}
        value={text(f.key)}
        onChange={(e) => set(f.key, e.target.value)}
      />
    );
  };

  return (
    <form
      className="space-y-8"
      onSubmit={(e) => {
        e.preventDefault();
        run(
          () => saveListing({ orgSlug, id: listingId, kind }, { ...values, slug: text("slug") || slugify(text("title")) }),
          (data) => {
            const href = (data as { href?: string } | undefined)?.href;
            if (href) router.push(href);
          },
        );
      }}
    >
      {!fixedKind ? (
        <fieldset>
          <legend className="mb-2 text-sm font-medium">What are you adding?</legend>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
            {LISTING_KINDS.map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => chooseKind(k)}
                aria-pressed={k === kind}
                className={cn(
                  "rounded-lg border p-3 text-left text-sm transition-colors hover:bg-muted",
                  k === kind && "border-primary bg-primary/5 ring-1 ring-primary",
                )}
              >
                <span className="block font-medium">{KIND_CONFIG[k].label}</span>
                <span className="mt-0.5 block text-xs text-muted-foreground">{KIND_CONFIG[k].description}</span>
              </button>
            ))}
          </div>
        </fieldset>
      ) : null}

      <FieldGroup>
        <Field>
          <FieldLabel htmlFor={`${id}-title`}>Title</FieldLabel>
          <Input
            id={`${id}-title`}
            required
            maxLength={160}
            value={text("title")}
            onChange={(e) => {
              set("title", e.target.value);
              if (!slugTouched) set("slug", slugify(e.target.value));
            }}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor={`${id}-slug`}>Address</FieldLabel>
          <Input
            id={`${id}-slug`}
            maxLength={80}
            value={text("slug")}
            onChange={(e) => {
              setSlugTouched(true);
              set("slug", e.target.value.toLowerCase());
            }}
          />
          <FieldDescription>Your website uses this to find the listing: /listings/{text("slug") || "address"}.</FieldDescription>
        </Field>
        <Field>
          <FieldLabel htmlFor={`${id}-summary`}>Summary</FieldLabel>
          <Textarea id={`${id}-summary`} required maxLength={2000} value={text("summary")} onChange={(e) => set("summary", e.target.value)} />
        </Field>
      </FieldGroup>

      <section>
        <h2 className="mb-3 font-serif text-xl">{config.label} details</h2>
        <FieldGroup className="grid gap-4 sm:grid-cols-2 [&>*]:min-w-0">
          {config.listing.map((f) => (
            <Field key={`${kind}-${f.key}`} className={cn(f.type === "list" || f.key === "requirements_short" ? "sm:col-span-2" : undefined)}>
              <FieldLabel htmlFor={`${id}-${f.key}`}>
                {f.label}
                {f.required ? null : <span className="font-normal text-muted-foreground"> (optional)</span>}
              </FieldLabel>
              {control(f)}
              {f.hint ? <FieldDescription>{f.hint}</FieldDescription> : null}
            </Field>
          ))}
        </FieldGroup>
      </section>

      <section>
        <h2 className="mb-3 font-serif text-xl">Visibility</h2>
        <FieldGroup className="grid gap-4 sm:grid-cols-2">
          <Field>
            <FieldLabel htmlFor={`${id}-status`}>Status</FieldLabel>
            <Dropdown
              id={`${id}-status`}
              className="w-full"
              value={text("status")}
              onChange={(v) => set("status", v)}
              options={Object.entries(LISTING_STATUSES).map(([value, label]) => ({ value, label }))}
            />
            <FieldDescription>Only published listings are served by the API.</FieldDescription>
          </Field>
          <Field>
            <FieldLabel htmlFor={`${id}-availability`}>Availability</FieldLabel>
            <Dropdown
              id={`${id}-availability`}
              className="w-full"
              value={text("availability")}
              onChange={(v) => set("availability", v)}
              options={Object.entries(AVAILABILITIES).map(([value, label]) => ({ value, label }))}
            />
            <FieldDescription>
              {kind === "workshop" ? "A workshop closes by itself after its date." : "Only “Open” listings take applications."}
            </FieldDescription>
          </Field>
        </FieldGroup>
      </section>

      <div className="flex gap-2">
        <Button type="submit" disabled={pending || !text("title").trim() || !text("summary").trim()}>
          {pending ? "Saving…" : listingId ? "Save changes" : `Create ${config.label.toLowerCase()}`}
        </Button>
        <Button type="button" variant="ghost" disabled={pending} onClick={() => router.back()}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { z } from "zod";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/forms/native";
import { createClient } from "@/lib/supabase/client";
import { profileChanged } from "@/lib/data/invalidate";

const schema = z.object({
  full_name: z.string().trim().min(2, "Enter your name").max(120),
  display_name: z.string().trim().max(60),
  headline: z.string().trim().max(160),
  bio: z.string().trim().max(2000),
  phone: z.string().trim().max(40),
  timezone: z.string().trim().min(1).max(64),
});
export type ProfileValues = z.infer<typeof schema>;

/** Direct write under RLS ("profiles: update own"); the guard trigger blocks email changes. */
export function ProfileForm({ userId, initial }: { userId: string; initial: ProfileValues }) {
  const router = useRouter();
  const [values, setValues] = useState(initial);
  const [errors, setErrors] = useState<Partial<Record<keyof ProfileValues, string[]>>>({});
  const [pending, startTransition] = useTransition();

  const bind = (key: keyof ProfileValues) => ({
    value: values[key],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => setValues((v) => ({ ...v, [key]: e.target.value })),
    "aria-invalid": Boolean(errors[key]),
  });

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const parsed = schema.safeParse(values);
    if (!parsed.success) return setErrors(z.flattenError(parsed.error).fieldErrors);
    setErrors({});
    startTransition(async () => {
      const { error } = await createClient()
        .from("profiles")
        .update({
          full_name: parsed.data.full_name,
          display_name: parsed.data.display_name || null,
          headline: parsed.data.headline || null,
          bio: parsed.data.bio || null,
          phone: parsed.data.phone || null,
          timezone: parsed.data.timezone,
        })
        .eq("id", userId);
      if (error) return void toast.error("Couldn't save your profile", { description: error.message });
      await profileChanged(); // expire the server cache for this profile
      toast.success("Profile saved");
      router.refresh();
    });
  }

  return (
    <form onSubmit={onSubmit} noValidate>
      <fieldset disabled={pending}>
        <FieldGroup>
          <Field data-invalid={Boolean(errors.full_name)}>
            <FieldLabel htmlFor="full_name">Full name</FieldLabel>
            <Input id="full_name" autoComplete="name" {...bind("full_name")} />
            <FieldError errors={errors.full_name?.map((message) => ({ message }))} />
          </Field>
          <Field>
            <FieldLabel htmlFor="display_name">Display name</FieldLabel>
            <Input id="display_name" placeholder="What colleagues call you" {...bind("display_name")} />
            <FieldDescription>Shown in menus and mentions. Leave blank to use your full name.</FieldDescription>
          </Field>
          <Field>
            <FieldLabel htmlFor="headline">Headline</FieldLabel>
            <Input id="headline" placeholder="Program lead, TryGone Academy" {...bind("headline")} />
          </Field>
          <Field>
            <FieldLabel htmlFor="bio">About</FieldLabel>
            <Textarea
              id="bio"
              maxLength={2000}
              placeholder="What you work on, and what people can ask you about."
              value={values.bio}
              onChange={(e) => setValues((v) => ({ ...v, bio: e.target.value }))}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="phone">Phone</FieldLabel>
            <Input id="phone" type="tel" autoComplete="tel" {...bind("phone")} />
          </Field>
          <Field>
            <FieldLabel htmlFor="timezone">Time zone</FieldLabel>
            <Input id="timezone" list="tz-list" {...bind("timezone")} />
            <datalist id="tz-list">
              {(typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("timeZone") : []).map((tz) => (
                <option key={tz} value={tz} />
              ))}
            </datalist>
          </Field>
          <div>
            <Button type="submit">{pending ? "Saving…" : "Save profile"}</Button>
          </div>
        </FieldGroup>
      </fieldset>
    </form>
  );
}

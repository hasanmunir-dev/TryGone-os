"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { DatePicker } from "@/components/forms/date-picker";
import { Dropdown, toOptions } from "@/components/forms/dropdown";
import { createClient } from "@/lib/supabase/client";
import { GENDERS, type PersonalDetails } from "../meta";

const TEXT: { key: keyof PersonalDetails; label: string; max: number; autoComplete?: string; type?: string; wide?: boolean }[] = [
  { key: "address", label: "Address", max: 300, autoComplete: "street-address", wide: true },
  { key: "city", label: "City", max: 80, autoComplete: "address-level2" },
  { key: "country", label: "Country", max: 80, autoComplete: "country-name" },
];
const EMERGENCY: typeof TEXT = [
  { key: "emergency_contact_name", label: "Name", max: 120 },
  { key: "emergency_contact_relation", label: "Relationship", max: 60 },
  { key: "emergency_contact_phone", label: "Phone", max: 40, type: "tel" },
];

/** Direct upsert under RLS ("profile_details: own"). */
export function PersonalDetailsForm({ userId, initial }: { userId: string; initial: PersonalDetails }) {
  const router = useRouter();
  const [values, setValues] = useState(initial);
  const [pending, startTransition] = useTransition();
  const set = (key: keyof PersonalDetails, value: string) => setValues((v) => ({ ...v, [key]: value }));

  const input = ({ key, label, max, autoComplete, type, wide }: (typeof TEXT)[number]) => (
    <Field key={key} className={wide ? "sm:col-span-2" : undefined}>
      <FieldLabel htmlFor={key}>{label}</FieldLabel>
      <Input
        id={key}
        type={type}
        maxLength={max}
        autoComplete={autoComplete}
        value={values[key]}
        onChange={(e) => set(key, e.target.value)}
      />
    </Field>
  );

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (values.date_of_birth && new Date(values.date_of_birth) > new Date()) {
      return void toast.error("The date of birth is in the future.");
    }
    startTransition(async () => {
      const row = Object.fromEntries(Object.entries(values).map(([key, value]) => [key, value.trim() || null]));
      const { error } = await createClient()
        .from("profile_details")
        .upsert({ ...row, user_id: userId }, { onConflict: "user_id" });
      if (error) return void toast.error("Couldn't save your details", { description: error.message });
      toast.success("Details saved");
      router.refresh();
    });
  }

  return (
    <form onSubmit={onSubmit}>
      <fieldset disabled={pending}>
        <FieldGroup>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field>
              <FieldLabel htmlFor="date_of_birth">Date of birth</FieldLabel>
              <DatePicker
                id="date_of_birth"
                min="1900-01-01"
                max={new Date().toISOString().slice(0, 10)}
                value={values.date_of_birth}
                onChange={(next) => set("date_of_birth", next)}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="gender">Gender</FieldLabel>
              <Dropdown
                id="gender"
                className="w-full"
                value={values.gender}
                onChange={(next) => set("gender", next)}
                options={[{ value: "", label: "—" }, ...toOptions(GENDERS)]}
              />
            </Field>
            {TEXT.map(input)}
          </div>
          <div>
            <h3 className="mb-3 text-sm font-medium">Emergency contact</h3>
            <div className="grid gap-4 sm:grid-cols-3">{EMERGENCY.map(input)}</div>
          </div>
          <div>
            <Button type="submit">{pending ? "Saving…" : "Save details"}</Button>
          </div>
        </FieldGroup>
      </fieldset>
    </form>
  );
}

"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Dropdown } from "@/components/forms/dropdown";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import type { Database } from "@/types/database.types";

type Category = Database["public"]["Enums"]["notification_category"];
type Digest = Database["public"]["Enums"]["digest_frequency"];

export const CONFIGURABLE: { category: Category; label: string; description: string }[] = [
  { category: "tasks", label: "Tasks", description: "Assignments, mentions, due dates" },
  { category: "projects", label: "Projects", description: "Milestones and project updates" },
  { category: "messaging", label: "Messages", description: "Mentions in channels and DMs" },
  { category: "academy", label: "Academy", description: "Enrollments, assignments, evaluations" },
  { category: "hr", label: "HR", description: "Leave and attendance" },
  { category: "finance", label: "Finance", description: "Expenses and budgets" },
  { category: "documents", label: "Documents", description: "Shares and expiry reminders" },
  { category: "teams", label: "Teams", description: "Team membership and announcements" },
];

type Pref = { in_app: boolean; email: boolean };

function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className="relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border border-transparent transition-colors aria-checked:bg-primary aria-[checked=false]:bg-input"
    >
      <span className="inline-block size-4 translate-x-0.5 rounded-full bg-background shadow transition-transform in-aria-checked:translate-x-4" />
    </button>
  );
}

/** Direct upserts under RLS ("notification_preferences: own", "notification_settings: own"). */
export function NotificationPreferences({
  userId,
  initialPrefs,
  initialDigest,
  initialPaused,
}: {
  userId: string;
  initialPrefs: Partial<Record<Category, Pref>>;
  initialDigest: Digest;
  initialPaused: boolean;
}) {
  const [prefs, setPrefs] = useState(initialPrefs);
  const [digest, setDigest] = useState(initialDigest);
  const [paused, setPaused] = useState(initialPaused);
  const [, startTransition] = useTransition();
  const router = useRouter();

  const get = (c: Category): Pref => prefs[c] ?? { in_app: true, email: true };

  function updatePref(category: Category, change: Partial<Pref>) {
    const previous = prefs;
    const next = { ...get(category), ...change };
    setPrefs((p) => ({ ...p, [category]: next })); // optimistic
    startTransition(async () => {
      const { error } = await createClient()
        .from("notification_preferences")
        .upsert({ user_id: userId, category, ...next }, { onConflict: "user_id,category" });
      if (error) {
        setPrefs(previous);
        toast.error("Couldn't save that change");
        return;
      }
      router.refresh(); // so the cached page doesn't show the old value later
    });
  }

  function updateSettings(change: { digest_frequency?: Digest; emails_paused?: boolean }) {
    const prev = { digest, paused };
    if (change.digest_frequency) setDigest(change.digest_frequency);
    if (change.emails_paused !== undefined) setPaused(change.emails_paused);
    startTransition(async () => {
      const { error } = await createClient()
        .from("notification_settings")
        .upsert(
          {
            user_id: userId,
            digest_frequency: change.digest_frequency ?? digest,
            emails_paused: change.emails_paused ?? paused,
          },
          { onConflict: "user_id" },
        );
      if (error) {
        setDigest(prev.digest);
        setPaused(prev.paused);
        toast.error("Couldn't save that change");
        return;
      }
      router.refresh();
    });
  }

  return (
    <div className="space-y-8">
      <div className="overflow-hidden rounded-lg border bg-card">
        <div className="grid grid-cols-[1fr_auto_auto] items-center gap-x-6 border-b bg-muted/50 px-4 py-2 text-xs font-medium text-muted-foreground">
          <span>Category</span>
          <span className="w-9 text-center">In-app</span>
          <span className="w-9 text-center">Email</span>
        </div>
        {CONFIGURABLE.map(({ category, label, description }) => (
          <div key={category} className="grid grid-cols-[1fr_auto_auto] items-center gap-x-6 border-b px-4 py-3 last:border-0">
            <div>
              <p className="text-sm font-medium">{label}</p>
              <p className="text-xs text-muted-foreground">{description}</p>
            </div>
            <Toggle label={`${label} in-app`} checked={get(category).in_app} onChange={(v) => updatePref(category, { in_app: v })} />
            <Toggle label={`${label} email`} checked={get(category).email} onChange={(v) => updatePref(category, { email: v })} />
          </div>
        ))}
      </div>

      <div className="space-y-4 rounded-lg border bg-card p-4">
        <div className="flex items-center justify-between gap-4">
          <div>
            <p className="text-sm font-medium">Pause optional emails</p>
            <p className="text-xs text-muted-foreground">Security, account and invitation emails still arrive.</p>
          </div>
          <Toggle label="Pause optional emails" checked={paused} onChange={(v) => updateSettings({ emails_paused: v })} />
        </div>
        <div className="flex items-center justify-between gap-4">
          <label htmlFor="digest" className="text-sm font-medium">
            Digest email
          </label>
          <Dropdown
            id="digest"
            className="w-32"
            value={digest}
            onChange={(next) => updateSettings({ digest_frequency: next as Digest })}
            options={[
              { value: "off", label: "Off" },
              { value: "daily", label: "Daily" },
              { value: "weekly", label: "Weekly" },
            ]}
          />
        </div>
      </div>
      <p className="text-xs text-muted-foreground">
        Always on: security alerts, account changes, invitations, receipts and application decisions.
      </p>
    </div>
  );
}

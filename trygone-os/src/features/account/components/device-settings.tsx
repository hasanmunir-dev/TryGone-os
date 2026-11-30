"use client";

import { useSyncExternalStore } from "react";
import { useTheme } from "next-themes";
import { BellOffIcon, BellRingIcon, LaptopIcon, MoonIcon, SunIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  enableDesktopNotifications,
  muteDesktopNotifications,
  showDesktopNotification,
  useDesktopNotifications,
} from "@/components/shell/browser-notifications";

// Settings kept in this browser, not in the account.

const THEMES = [
  { value: "light", label: "Light", icon: SunIcon },
  { value: "dark", label: "Dark", icon: MoonIcon },
  { value: "system", label: "Follow my device", icon: LaptopIcon },
];

const noopSubscribe = () => () => {};

export function ThemePicker() {
  const { theme, setTheme } = useTheme();
  // The server doesn't know the choice, so nothing is marked until mounted.
  const mounted = useSyncExternalStore(noopSubscribe, () => true, () => false);
  return (
    <div role="radiogroup" aria-label="Theme" className="grid gap-3 sm:grid-cols-3">
      {THEMES.map(({ value, label, icon: Icon }) => (
        <button
          key={value}
          type="button"
          role="radio"
          aria-checked={mounted && theme === value}
          onClick={() => setTheme(value)}
          className="flex flex-col items-center gap-2 rounded-lg border bg-card p-4 text-sm hover:bg-muted aria-checked:border-primary aria-checked:bg-secondary aria-checked:font-medium"
        >
          <Icon className="size-5" />
          {label}
        </button>
      ))}
    </div>
  );
}

export function DesktopNotificationSetting() {
  const desktop = useDesktopNotifications();
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-card p-4">
      <div>
        <p className="text-sm font-medium">Desktop notifications on this device</p>
        <p className="text-xs text-muted-foreground">
          {desktop === "unsupported"
            ? "This browser doesn't support them."
            : desktop === "denied"
              ? "Blocked in your browser's site settings. Allow notifications there first."
              : desktop === "on"
                ? "On: messages and every other notification, while TryGone OS is open in a tab."
                : "Off."}
        </p>
      </div>
      {desktop === "unsupported" || desktop === "denied" ? null : (
        <div className="flex gap-2">
          {desktop === "on" ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() =>
                showDesktopNotification({
                  id: crypto.randomUUID(),
                  title: "TryGone OS",
                  body: "Browser notifications are working.",
                  onClick: () => {},
                })
              }
            >
              Send a test
            </Button>
          ) : null}
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => (desktop === "on" ? muteDesktopNotifications() : void enableDesktopNotifications())}
          >
            {desktop === "on" ? <BellOffIcon data-icon="inline-start" /> : <BellRingIcon data-icon="inline-start" />}
            {desktop === "on" ? "Turn off" : "Turn on"}
          </Button>
        </div>
      )}
    </div>
  );
}

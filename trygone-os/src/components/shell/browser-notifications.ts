"use client";

import { useSyncExternalStore } from "react";

// Desktop notifications through the browser's Notification API. They appear
// while TryGone OS is open in a tab, including a tab in the background.

export type DesktopState = "unsupported" | "default" | "denied" | "on" | "off";

const MUTED = "tg:desktop-notifications:off";
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((listener) => listener());

function read(): DesktopState {
  if (typeof Notification === "undefined") return "unsupported";
  if (Notification.permission !== "granted") return Notification.permission;
  return localStorage.getItem(MUTED) ? "off" : "on";
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  // Another tab may change the setting; the browser may change the permission.
  window.addEventListener("storage", listener);
  window.addEventListener("focus", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
    window.removeEventListener("focus", listener);
  };
}

export const useDesktopNotifications = () => useSyncExternalStore(subscribe, read, () => "unsupported" as const);

/** Must run from a click: browsers only ask in response to one. */
export async function enableDesktopNotifications() {
  localStorage.removeItem(MUTED);
  if (typeof Notification !== "undefined" && Notification.permission === "default") {
    await Notification.requestPermission();
  }
  changed();
  return read();
}

export function muteDesktopNotifications() {
  localStorage.setItem(MUTED, "1");
  changed();
}

export function showDesktopNotification(input: { id: string; title: string; body?: string | null; onClick: () => void }) {
  if (read() !== "on") return;
  try {
    // The tag keeps several open tabs from showing the same one twice.
    const notification = new Notification(input.title, { body: input.body ?? undefined, tag: input.id, icon: "/favicon.ico" });
    notification.onclick = () => {
      window.focus();
      input.onClick();
      notification.close();
    };
  } catch {
    // Some mobile browsers allow notifications only from a service worker.
  }
}

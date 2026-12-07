"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

/** Values to put in the URL. An empty one is removed. */
export type Changes = Record<string, string | undefined>;

// The address bar only changes once the new page has arrived. Remember what was
// last asked for, so a second change made in the meantime keeps the first.
let intended: { path: string; search: string } | null = null;

export function mergeSearch(search: string, changes: Changes) {
  const params = new URLSearchParams(search);
  for (const [name, value] of Object.entries(changes)) {
    if (value) params.set(name, value);
    else params.delete(name);
  }
  const text = params.toString();
  return text ? `?${text}` : "";
}

/**
 * Changes the URL, and with it what the server renders. `pending` is true until
 * the new results are on screen; the old ones stay until then.
 */
export function useUrlFilters() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    intended = null;
  }, [pathname, searchParams]);

  const go = useCallback(
    (changes: Changes, { history = "replace" }: { history?: "push" | "replace" } = {}) => {
      const from = intended?.path === pathname ? intended.search : window.location.search;
      const search = mergeSearch(from, changes);
      intended = { path: pathname, search };
      startTransition(() => router[history](`${pathname}${search}`, { scroll: false }));
    },
    [pathname, router],
  );

  return { go, pending, pathname, searchParams };
}

/**
 * The text of a search box whose value also lives in the URL. The box keeps its
 * own copy, so typing is never undone by the URL catching up; a change made
 * elsewhere (the back button, a link) replaces it. Call `sent` with what was
 * put in the URL.
 */
export function useUrlText(value: string) {
  const [box, setBox] = useState({ text: value, url: value, sent: [] as string[] });
  if (value !== box.url) {
    const at = box.sent.indexOf(value);
    setBox({ url: value, text: at < 0 ? value : box.text, sent: at < 0 ? [] : box.sent.slice(at + 1) });
  }
  const setText = useCallback((text: string) => setBox((b) => ({ ...b, text })), []);
  const sent = useCallback((text: string) => setBox((b) => ({ ...b, sent: [...b.sent, text] })), []);
  return { text: box.text, setText, sent };
}

/**
 * A search over rows the browser already has: filters on every keystroke and
 * keeps the URL in step without asking the server.
 */
export function useLiveSearch(name: string) {
  const { text, setText, sent } = useUrlText(useSearchParams().get(name) ?? "");
  const type = (next: string) => {
    setText(next);
    sent(next);
    replaceSearch({ [name]: next });
  };
  return [text, type] as const;
}

/** Changes the URL in place, for lists filtered in the browser. */
export function replaceSearch(changes: Changes) {
  window.history.replaceState(null, "", `${window.location.pathname}${mergeSearch(window.location.search, changes)}`);
}

/** Changing a filter starts the list at its first page again. */
export const withReset = (changes: Changes, pageParam: string | string[]): Changes => ({
  ...changes,
  ...Object.fromEntries([pageParam].flat().map((name) => [name, undefined])),
});

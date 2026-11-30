"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { SearchIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { search, type SearchHit } from "@/features/search/actions";

/** Search projects, tasks, people and messages (⌘K / Ctrl+K). */
export function SearchButton({ orgSlug }: { orgSlug: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  // Results remember which query they answer, so stale ones are never shown.
  const [results, setResults] = useState<{ query: string; hits: SearchHit[]; error?: string }>({ query: "", hits: [] });
  const wanted = query.trim();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.defaultPrevented && e.key.toLowerCase() === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (!open || wanted.length < 2) return;
    let current = true;
    const timer = setTimeout(async () => {
      const result = await search({ orgSlug, query: wanted }).catch(() => null);
      if (!current) return;
      setResults(
        result?.ok
          ? { query: wanted, hits: result.data ?? [] }
          : { query: wanted, hits: [], error: result?.error ?? "Search didn't work. Try again." },
      );
    }, 300);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [open, wanted, orgSlug]);

  const close = () => {
    setOpen(false);
    setQuery("");
  };
  const answered = results.query === wanted;

  return (
    <>
      <Button
        variant="outline"
        className="h-8 w-full max-w-64 justify-start gap-2 text-muted-foreground max-sm:hidden"
        onClick={() => setOpen(true)}
      >
        <SearchIcon />
        <span className="flex-1 text-left">Search…</span>
        <kbd className="rounded border bg-muted px-1.5 font-mono text-[0.65rem]">Ctrl K</kbd>
      </Button>
      <Button variant="ghost" size="icon" className="sm:hidden" aria-label="Search" onClick={() => setOpen(true)}>
        <SearchIcon />
      </Button>
      <Dialog open={open} onOpenChange={(o) => (o ? setOpen(true) : close())}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Search</DialogTitle>
            <DialogDescription>Projects, tasks (try a number like WEB-12), people and messages.</DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const first = answered ? results.hits[0] : undefined;
              if (first) {
                close();
                router.push(first.href);
              }
            }}
          >
            <Input
              aria-label="Search"
              placeholder="Type at least two characters"
              autoFocus
              maxLength={100}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </form>
          <div className="max-h-[50svh] overflow-y-auto" aria-live="polite">
            {wanted.length < 2 ? null : !answered ? (
              <p className="py-3 text-sm text-muted-foreground">Searching…</p>
            ) : results.error ? (
              <p className="py-3 text-sm text-destructive">{results.error}</p>
            ) : !results.hits.length ? (
              <p className="py-3 text-sm text-muted-foreground">Nothing found.</p>
            ) : (
              <ul className="divide-y">
                {results.hits.map((hit) => (
                  <li key={`${hit.kind}-${hit.href}-${hit.title}`}>
                    <Link href={hit.href} onClick={close} className="flex items-baseline gap-3 rounded-md px-2 py-2 hover:bg-muted">
                      <span className="w-16 shrink-0 text-xs text-muted-foreground">{hit.kind}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm">{hit.title}</span>
                        <span className="block truncate text-xs text-muted-foreground">{hit.detail}</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

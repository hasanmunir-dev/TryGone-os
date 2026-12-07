import { Badge } from "@/components/ui/badge";

const dateTime = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });
const dateOnly = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" });

export function fmtDateTime(iso: string | null | undefined) {
  return iso ? `${dateTime.format(new Date(iso))} UTC` : "—";
}
export function fmtDate(iso: string | null | undefined) {
  return iso ? dateOnly.format(new Date(iso)) : "—";
}

export function OrgStatusBadge({ suspendedAt, deletedAt }: { suspendedAt: string | null; deletedAt: string | null }) {
  if (deletedAt) return <Badge variant="outline" className="text-muted-foreground">Archived</Badge>;
  if (suspendedAt) return <Badge className="border-transparent bg-destructive/15 text-destructive">Suspended</Badge>;
  return <Badge className="border-transparent bg-secondary text-secondary-foreground">Active</Badge>;
}

export function Stat({ label, value, hint }: { label: string; value: number | string; hint?: string }) {
  return (
    <div className="rounded-lg border bg-card p-4">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 font-serif text-3xl">{value}</p>
      {hint ? <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

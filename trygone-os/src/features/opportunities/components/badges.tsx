import { Badge } from "@/components/ui/badge";
import { AVAILABILITIES, kindLabel, LISTING_STATUSES, statusLabel } from "../kinds";

export function KindBadge({ kind }: { kind: string }) {
  return <Badge variant="outline">{kindLabel(kind)}</Badge>;
}

export function ListingStatusBadge({ status, availability }: { status: string; availability: string }) {
  if (status !== "published") {
    return <Badge variant="secondary">{LISTING_STATUSES[status as keyof typeof LISTING_STATUSES] ?? status}</Badge>;
  }
  return (
    <Badge variant={availability === "open" ? "default" : "secondary"}>
      {availability === "open" ? "Live" : `Live · ${AVAILABILITIES[availability as keyof typeof AVAILABILITIES] ?? availability}`}
    </Badge>
  );
}

export function ApplicationStatusBadge({ kind, status }: { kind: string; status: string }) {
  const variant = status === "new" ? "default" : status === "rejected" ? "destructive" : status === "accepted" ? "outline" : "secondary";
  return <Badge variant={variant}>{statusLabel(kind, status)}</Badge>;
}

import "server-only";
import { safeTimeZone } from "@/features/hr/dates";

/** Today where the organization is, as printed on a certificate. */
export const today = (timeZone: string) =>
  new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: safeTimeZone(timeZone),
  }).format(new Date());

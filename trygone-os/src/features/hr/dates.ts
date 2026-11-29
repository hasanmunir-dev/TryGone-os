// Attendance is recorded per calendar day in the organization's time zone.

/** The zone itself if the runtime knows it, otherwise UTC. */
export function safeTimeZone(timeZone: string | null | undefined) {
  try {
    new Intl.DateTimeFormat("en", { timeZone: timeZone ?? "UTC" });
    return timeZone ?? "UTC";
  } catch {
    return "UTC";
  }
}

/** "2026-11-29" for an instant in a time zone. */
export function dateIn(timeZone: string, instant: Date = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(instant);
}

/** "09:30" (24-hour) for an instant in a time zone. */
export function timeIn(timeZone: string, iso: string) {
  return new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(
    new Date(iso),
  );
}

/** The instant at which clocks in `timeZone` show `date` `time`. */
export function zonedToUtc(timeZone: string, date: string, time: string) {
  const wanted = Date.parse(`${date}T${time}:00Z`);
  const shown = (ms: number) => Date.parse(`${dateIn(timeZone, new Date(ms))}T${timeIn(timeZone, new Date(ms).toISOString())}:00Z`);
  // Two passes settle daylight-saving boundaries.
  let guess = wanted - (shown(wanted) - wanted);
  guess -= shown(guess) - wanted;
  return new Date(guess).toISOString();
}

export function hoursBetween(from: string | null, to: string | null) {
  if (!from || !to) return null;
  const minutes = Math.max(0, Math.round((Date.parse(to) - Date.parse(from)) / 60_000));
  return `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, "0")}m`;
}

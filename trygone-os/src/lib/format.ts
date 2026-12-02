// Fixed locale so server and browser render the same text. Instants are shown in the
// time zone passed in (the viewer's, else the organization's); calendar dates such as
// "2026-12-01" carry no time of day and are never shifted.
const formatters = new Map<string, Intl.DateTimeFormat>();

function formatter(timeZone: string, withTime: boolean) {
  const key = `${timeZone}|${withTime}`;
  let f = formatters.get(key);
  if (!f) {
    try {
      f = new Intl.DateTimeFormat("en-GB", withTime ? { dateStyle: "medium", timeStyle: "short", timeZone } : { dateStyle: "medium", timeZone });
    } catch {
      f = new Intl.DateTimeFormat("en-GB", withTime ? { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" } : { dateStyle: "medium", timeZone: "UTC" });
    }
    formatters.set(key, f);
  }
  return f;
}

const isCalendarDate = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value);

export const formatDate = (iso: string, timeZone = "UTC") =>
  formatter(isCalendarDate(iso) ? "UTC" : timeZone, false).format(new Date(iso));

/** Date and time in `timeZone`, e.g. "2 Dec 2026, 14:30". */
export const formatDateTime = (iso: string, timeZone = "UTC") =>
  formatter(timeZone, true).format(new Date(iso));

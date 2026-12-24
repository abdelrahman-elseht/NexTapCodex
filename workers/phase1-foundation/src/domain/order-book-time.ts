// Owns the order book's calendar: the local day and hour of a time in a page's time zone, and when its nightly run comes.
// Used by domain/order-book.ts (which hands them on) and the page's object.

const dayFormats = new Map<string, Intl.DateTimeFormat>();
const hourFormats = new Map<string, Intl.DateTimeFormat>();
function format(cache: Map<string, Intl.DateTimeFormat>, zone: string, options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  let found = cache.get(zone);
  if (!found) {
    try { found = new Intl.DateTimeFormat("en-CA", { timeZone: zone, ...options }); } catch { found = new Intl.DateTimeFormat("en-CA", { timeZone: "UTC", ...options }); }
    cache.set(zone, found);
  }
  return found;
}
/** The local day (YYYY-MM-DD) of a time in a time zone. */
export const dayIn = (ms: number, zone: string) => format(dayFormats, zone, { year: "numeric", month: "2-digit", day: "2-digit" }).format(ms);
/** The local hour (0 to 23) of a time in a time zone. */
export function hourIn(ms: number, zone: string): number {
  const hour = Number(format(hourFormats, zone, { hour: "2-digit", hourCycle: "h23" }).format(ms));
  return Number.isInteger(hour) && hour >= 0 && hour < 24 ? hour : 0;
}

/** The next nightly run: 15 minutes after the coming local midnight in the page's time zone. */
export function nextNightlyRun(now: number, zone: string): number {
  const today = dayIn(now, zone);
  // walk hour by hour to the first hour of the next local day, then back to its start by minutes (time zones step at most
  // an hour around a clock change, so this lands on the local midnight)
  let at = now + 3_600_000 - (now % 3_600_000);
  while (dayIn(at, zone) === today) at += 3_600_000;
  while (dayIn(at - 60_000, zone) !== today) at -= 60_000;
  return at + 15 * 60_000;
}

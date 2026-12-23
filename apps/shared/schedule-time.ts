// Shared by the owner and staff apps. Converts between the page's local date and time (what owners pick) and the UTC instants the schedule API stores.
// Uses only the browser's Intl time zone data; no library.

function zoneParts(instant: number, timeZone: string): Record<string, string> {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZoneName: "longOffset" }).formatToParts(new Date(instant));
  return Object.fromEntries(parts.map((part) => [part.type, part.value]));
}

function offsetMinutes(instant: number, timeZone: string): number {
  const match = /([+-])(\d{2}):?(\d{2})?/.exec(zoneParts(instant, timeZone).timeZoneName ?? "");
  if (!match) return 0;
  return (match[1] === "-" ? -1 : 1) * (Number(match[2]) * 60 + Number(match[3] ?? 0));
}

/** "2026-12-08T10:00:00Z" in Africa/Cairo → "2026-12-08T12:00" for a datetime-local box; "" when empty or unreadable. */
export function utcToLocalInput(iso: string | null | undefined, timeZone: string): string {
  const instant = iso ? Date.parse(iso) : NaN;
  if (!Number.isFinite(instant)) return "";
  try {
    const p = zoneParts(instant, timeZone);
    return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
  } catch { return ""; }
}

/** "2026-12-08T12:00" picked in Africa/Cairo → "2026-12-08T10:00:00.000Z"; "" when empty, unreadable or the zone is unknown. */
export function localInputToUtc(local: string, timeZone: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(local);
  if (!match) return "";
  const wall = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]), Number(match[4]), Number(match[5]));
  try {
    // Two passes settle the offset on days when clocks change.
    let instant = wall - offsetMinutes(wall, timeZone) * 60_000;
    instant = wall - offsetMinutes(instant, timeZone) * 60_000;
    return new Date(instant).toISOString();
  } catch { return ""; }
}

/** The zone's UTC offset at that instant, as the API expects ("+02:00"); "" when it can't be read. */
export function utcOffsetAt(iso: string, timeZone: string): string {
  const instant = Date.parse(iso);
  if (!Number.isFinite(instant)) return "";
  try {
    const name = zoneParts(instant, timeZone).timeZoneName ?? "";
    return name.replace("GMT", "") || "+00:00";
  } catch { return ""; }
}

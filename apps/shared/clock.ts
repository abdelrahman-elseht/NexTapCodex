// How the owner and cashier screens print a time people read: 12 hours with AM and PM, ص and م in Arabic with the digits 0 to 9. Not for stored
// values, exports a program reads or time inputs, which stay 24 hours.
export type ClockLocale = "en" | "ar";
type At = number | string | Date;

/** "8:05 PM". `timeZone` when the time belongs to a place other than the device. */
export function clockTime(at: At, locale: ClockLocale, timeZone?: string): string {
  return new Intl.DateTimeFormat(locale === "ar" ? "ar-EG-u-nu-latn" : "en-US", { hour: "numeric", minute: "2-digit", hour12: true, ...(timeZone ? { timeZone } : {}) })
    .format(new Date(at));
}

/** A date written as `date` asks, then the time: "22 Dec, 8:05 PM". */
export function dateClockTime(at: At, locale: ClockLocale, date: Intl.DateTimeFormatOptions, timeZone?: string): string {
  const day = new Intl.DateTimeFormat(locale === "ar" ? "ar-EG-u-nu-latn" : "en-GB", { ...date, ...(timeZone ? { timeZone } : {}) }).format(new Date(at));
  return `${day}${locale === "ar" ? "،" : ","} ${clockTime(at, locale, timeZone)}`;
}

/** A whole hour, 0 to 23, as people say it: "8 PM", "8 م". */
export function hourName(hour: number, locale: ClockLocale): string {
  const at = ((hour % 24) + 24) % 24;
  return `${at % 12 || 12} ${at < 12 ? (locale === "ar" ? "ص" : "AM") : locale === "ar" ? "م" : "PM"}`;
}

/** An "HH:MM" wall time as people say it: "9:00 AM". */
export function wallTime(time: string, locale: ClockLocale): string {
  const hour = Number(time.slice(0, 2));
  const half = hour < 12 ? (locale === "ar" ? "ص" : "AM") : locale === "ar" ? "م" : "PM";
  return `${hour % 12 || 12}:${time.slice(3, 5)} ${half}`;
}

/** Whose clock a time is on, in plain words: "Cairo time", "بتوقيت القاهرة". */
export function zoneWords(timeZone: string, locale: ClockLocale): string {
  if (timeZone === "Africa/Cairo") return locale === "ar" ? "بتوقيت القاهرة" : "Cairo time";
  const city = timeZone.split("/").pop()!.replace(/_/g, " ");
  return locale === "ar" ? `بتوقيت ${city}` : `${city} time`;
}

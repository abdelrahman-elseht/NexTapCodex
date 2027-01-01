// Owns how menu times are written for owners, in English and Arabic: a time's name, its hours, days and dates, and short
// lists of names. Pure; the Menu times page and its New time window read it.
import { wallTime } from "@/apps/shared/clock";
import type { MenuTime } from "@/workers/phase1-foundation/src/domain/menu-times";
import type { Locale } from "../catalog-model";

export const say = (locale: Locale, en: string, ar: string) => locale === "en" ? en : ar;

export const timeName = (time: Pick<MenuTime, "name">, locale: Locale): string => time.name[locale] || time.name.en || time.name.ar || "";

/** "8:00 AM", "8:00 ص"; minutes after midnight, past a day wrapping round. */
export function clockWords(minute: number, locale: Locale): string {
  const at = ((minute % 1440) + 1440) % 1440;
  return wallTime(`${String(Math.floor(at / 60)).padStart(2, "0")}:${String(at % 60).padStart(2, "0")}`, locale);
}

export const rangeWords = (start: number, end: number, locale: Locale): string =>
  say(locale, `${clockWords(start, "en")} to ${clockWords(end, "en")}`, `من ${clockWords(start, "ar")} إلى ${clockWords(end, "ar")}`);

export const listWords = (names: readonly string[], locale: Locale): string => names.join(say(locale, ", ", "، "));

/** "Lunch and Dinner", "الغداء والعشاء". */
export function andWords(names: readonly string[], locale: Locale): string {
  if (names.length < 2) return names[0] ?? "";
  return `${listWords(names.slice(0, -1), locale)}${say(locale, " and ", " و")}${names[names.length - 1]}`;
}

/** Hours from a minute to the same one are the whole day, until the café closes. */
export const hoursWords = (time: Pick<MenuTime, "hours">, locale: Locale): string =>
  listWords(time.hours.map(([start, end]) => start === end ? say(locale, "All day", "طوال اليوم") : rangeWords(start, end, locale)), locale);

/** Week days as the owner reads them: the week starts on Saturday. 0 is Sunday. */
export const WEEK = [6, 0, 1, 2, 3, 4, 5] as const;
const DAYS = {
  en: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"],
  ar: ["الأحد", "الإثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"],
};
export const dayName = (day: number, locale: Locale): string => DAYS[locale][day]!;

/** "Every day", "Sun to Thu" for a run of three or more, else "Sat, Mon". No days given means every day. */
export function daysWords(days: readonly number[] | undefined, locale: Locale): string {
  if (!days || days.length >= 7) return say(locale, "Every day", "كل يوم");
  const at = WEEK.flatMap((day, index) => days.includes(day) ? [index] : []);
  // A run may go past Friday into Saturday: it starts at the day whose day before is not picked.
  const start = at.find((index) => !at.includes((index + 6) % 7)) ?? 0;
  if (at.length >= 3 && at.every((_, step) => at.includes((start + step) % 7))) {
    const first = WEEK[start]!, last = WEEK[(start + at.length - 1) % 7]!;
    return say(locale, `${dayName(first, "en")} to ${dayName(last, "en")}`, `من ${dayName(first, "ar")} إلى ${dayName(last, "ar")}`);
  }
  return listWords(at.map((index) => dayName(WEEK[index]!, locale)), locale);
}

/** "8 Feb", "8 فبراير", from a YYYY-MM-DD date. */
export const dateWords = (date: string, locale: Locale): string =>
  new Intl.DateTimeFormat(locale === "ar" ? "ar-EG-u-nu-latn" : "en-GB", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`));

/** "8 Feb to 9 Mar", "8 Feb" for one day, "From 8 Feb", "Until 9 Mar"; empty without dates. */
export function datesWords(from: string | undefined, to: string | undefined, locale: Locale): string {
  if (from && from === to) return dateWords(from, locale);
  if (from && to) return say(locale, `${dateWords(from, "en")} to ${dateWords(to, "en")}`, `من ${dateWords(from, "ar")} إلى ${dateWords(to, "ar")}`);
  if (from) return say(locale, `From ${dateWords(from, "en")}`, `من ${dateWords(from, "ar")}`);
  return to ? say(locale, `Until ${dateWords(to, "en")}`, `حتى ${dateWords(to, "ar")}`) : "";
}

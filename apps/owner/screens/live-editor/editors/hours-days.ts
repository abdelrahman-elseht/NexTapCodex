// Owns setting one time for several days at once: each day's hours as they are saved, writing the picked days without
// touching the others (a day with two opening times keeps both), and the short words for a week ("Mon to Fri, 7 AM to
// 6 PM"). Rows are Monday first. The stored shape is hours-model.ts's; nothing new is written.
import { hourName, wallTime } from "@/apps/shared/clock";
import type { Locale } from "../copy";
import type { ProfileModel } from "../profile-model";
import { CLOSED, DAY_NAMES, minuteOf, rowsFrom, timeOf, timezoneOf, weekOf, type DayRow } from "./hours-model";

export type Range = { start: string; end: string };
/** One day's opening times; none is closed. */
export type Day = { ranges: Range[] };

type Interval = NonNullable<ProfileModel["openingWeek"]>["intervals"][number];

const weekdayOfRow = (index: number) => (index + 1) % 7;
const pageLocale = (model: ProfileModel): Locale => (model.language === "ar" ? "ar" : "en");

export const hasHours = (model: ProfileModel): boolean => Boolean(model.openingWeek?.intervals?.length || model.openingHours.length);

/** True when the page lists hours the day-by-day screen cannot read (no week, and a row that is not one weekday). */
export function writtenAnotherWay(model: ProfileModel): boolean {
  if (model.openingWeek?.intervals?.length) return false;
  const known = [...DAY_NAMES.en, ...DAY_NAMES.ar].map((name) => name.toLowerCase());
  return model.openingHours.some((row) => !known.includes(row.day.trim().toLowerCase()));
}

export function weekDays(model: ProfileModel): Day[] {
  const intervals = model.openingWeek?.intervals;
  if (intervals?.length) {
    return Array.from({ length: 7 }, (_, index) => ({
      ranges: intervals.filter((each) => each.weekday === weekdayOfRow(index))
        .sort((a, b) => a.startMinute - b.startMinute)
        .map((each) => (each.allDay ? { start: "00:00", end: "00:00" } : { start: timeOf(each.startMinute), end: timeOf(each.endMinute % 1440) })),
    }));
  }
  if (!model.openingHours.length) return Array.from({ length: 7 }, () => ({ ranges: [] }));
  return rowsFrom(model).map((row) => ({ ranges: row.open ? [{ start: row.start, end: row.end }] : [] }));
}

/** What the time boxes show for a day: its own first time, or for a closed day the first open day's. */
export function dayValue(days: Day[], index: number): DayRow {
  const own = days[index]?.ranges[0];
  const any = own ?? days.find((day) => day.ranges.length)?.ranges[0] ?? { start: "09:00", end: "17:00" };
  return { open: Boolean(own), start: any.start, end: any.end };
}

const dayText = (day: Day, locale: Locale): string =>
  day.ranges.length ? day.ranges.map((range) => `${range.start}–${range.end}`).join(", ") : CLOSED[locale];

/** `model` with the picked days set to `value` and every other day as `base` had it. With nothing picked, the hours are
 *  `base`'s again. Special dates and the time zone are left as `model` has them. */
export function applyDays(model: ProfileModel, base: ProfileModel, picked: readonly number[], value: DayRow | null): ProfileModel {
  const timezone = timezoneOf(model);
  if (!picked.length || !value) {
    const next: ProfileModel = { ...model, openingHours: base.openingHours };
    if (base.openingWeek) next.openingWeek = { ...base.openingWeek, timezone };
    else delete next.openingWeek;
    return timezone === timezoneOf(base) || base.openingWeek ? next : withTimezone(next, timezone);
  }
  const locale = pageLocale(model);
  const days = weekDays(base);
  const chosen = new Set(picked);
  const intervals: Interval[] = [];
  const openingHours = DAY_NAMES[locale].map((name, index) => {
    if (chosen.has(index)) {
      intervals.push(...weekOf(Array.from({ length: 7 }, (_, row) => ({ ...value, open: value.open && row === index }))));
      return { day: name, hours: value.open ? `${value.start}–${value.end}` : CLOSED[locale] };
    }
    const day = days[index]!;
    const stored = base.openingWeek?.intervals?.filter((each) => each.weekday === weekdayOfRow(index)) ?? [];
    if (stored.length) intervals.push(...stored);
    else intervals.push(...day.ranges.map((range) => ({ weekday: weekdayOfRow(index), startMinute: minuteOf(range.start), endMinute: minuteOf(range.end), allDay: false })));
    // Two times a day: the page's own row says it better than a rebuilt one.
    const row = day.ranges.length > 1 ? base.openingHours.find((each) => each.day === name) : undefined;
    return row ?? { day: name, hours: dayText(day, locale) };
  });
  return { ...model, openingHours, openingWeek: { timezone, intervals } };
}

/** The hours in another time zone. A page with no hours yet gets none invented. */
export function withTimezone(model: ProfileModel, timezone: string): ProfileModel {
  if (model.openingWeek) return { ...model, openingWeek: { ...model.openingWeek, timezone } };
  return { ...model, openingWeek: { timezone, intervals: model.openingHours.length ? weekOf(rowsFrom(model)) : [] } };
}

/** The owner's own pick of the café's zone: the hours move to it, and the next publish moves the page's clock too. */
export function pickTimezone(model: ProfileModel, timezone: string): ProfileModel {
  return { ...withTimezone(model, timezone), cafeTimeZone: timezone };
}

const SHORT = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export function daysName(from: number, to: number, locale: Locale): string {
  if (from === 0 && to === 6) return locale === "ar" ? "كل يوم" : "Every day";
  if (from === to) return DAY_NAMES[locale][from]!;
  const names = locale === "ar" ? DAY_NAMES.ar : SHORT;
  if (to === from + 1) return locale === "ar" ? `${names[from]} و${names[to]}` : `${names[from]} and ${names[to]}`;
  return locale === "ar" ? `${names[from]} إلى ${names[to]}` : `${names[from]} to ${names[to]}`;
}

/** "7 AM", "7:30 AM". */
export const shortTime = (time: string, locale: Locale): string =>
  time.slice(3, 5) === "00" ? hourName(Number(time.slice(0, 2)), locale) : wallTime(time, locale);

export function rangesName(ranges: readonly Range[], locale: Locale): string {
  if (!ranges.length) return CLOSED[locale];
  return ranges.map((range) => (range.start === range.end
    ? (locale === "ar" ? "مفتوح 24 ساعة" : "Open 24 hours")
    : `${shortTime(range.start, locale)} ${locale === "ar" ? "إلى" : "to"} ${shortTime(range.end, locale)}`)).join(locale === "ar" ? "، " : ", ");
}

export type WeekGroup = { from: number; to: number; ranges: Range[]; picked: boolean };

/** Days next to each other with the same hours, as one line; picked days are never joined to the others. */
export function weekGroups(days: Day[], picked: readonly number[] = []): WeekGroup[] {
  const groups: WeekGroup[] = [];
  days.forEach((day, index) => {
    const chosen = picked.includes(index);
    const last = groups[groups.length - 1];
    if (last && last.picked === chosen && JSON.stringify(last.ranges) === JSON.stringify(day.ranges)) last.to = index;
    else groups.push({ from: index, to: index, ranges: day.ranges, picked: chosen });
  });
  return groups;
}

/** The first screen's line under "Opening hours": every open day, those with the same times named together. With more
 *  than two sets of times, the open days and that the times differ. */
export function hoursSummary(model: ProfileModel, locale: Locale): string {
  if (!hasHours(model)) return locale === "ar" ? "لم تُحدد بعد" : "Not set yet";
  if (writtenAnotherWay(model)) return model.openingHours.map((row) => `${row.day} ${row.hours}`).join(" · ");
  const days = weekDays(model);
  const comma = locale === "ar" ? "، " : ", ";
  const times = new Map<string, string[]>();
  for (const group of weekGroups(days)) {
    if (!group.ranges.length) continue;
    const when = rangesName(group.ranges, locale);
    times.set(when, [...(times.get(when) ?? []), daysName(group.from, group.to, locale)]);
  }
  if (!times.size) return locale === "ar" ? "مغلق كل الأيام" : "Closed every day";
  if (times.size > 2) {
    const open = weekGroups(days.map((day) => ({ ranges: day.ranges.length ? [{ start: "00:00", end: "00:00" }] : [] })))
      .filter((group) => group.ranges.length).map((group) => daysName(group.from, group.to, locale));
    return `${open.join(comma)}${comma}${locale === "ar" ? "مواعيد مختلفة" : "different times"}`;
  }
  return [...times].map(([when, named]) => `${named.join(comma)}${comma}${when}`).join(" · ");
}

/** The hours screen's button for `count` picked days. */
export function saveDaysLabel(count: number, locale: Locale): string {
  if (!count) return locale === "ar" ? "حفظ" : "Save";
  if (locale === "en") return count === 1 ? "Save for 1 day" : `Save for ${count} days`;
  return ["حفظ ليوم واحد", "حفظ ليومين", "حفظ لثلاثة أيام", "حفظ لأربعة أيام", "حفظ لخمسة أيام", "حفظ لستة أيام", "حفظ لسبعة أيام"][count - 1] ?? "حفظ";
}

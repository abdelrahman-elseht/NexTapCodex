// Owns the "hours" screen's rules: which days are picked when it opens, what picking and timing them writes, and the one
// line that says the week. The stored shape and the writing of several days are the live editor's (hours-days.ts,
// hours-model.ts). Excludes the screen (hours.tsx). Pure: no DOM, no network.
import { applyDays, dayValue, daysName, hasHours, rangesName, weekDays, writtenAnotherWay } from "@/apps/owner/screens/live-editor/editors/hours-days";
import { DAY_NAMES, DEFAULT_TIMEZONE, type DayRow } from "@/apps/owner/screens/live-editor/editors/hours-model";
import { wallTime } from "@/apps/shared/clock";
import { arMinutes } from "@/workers/phase1-foundation/src/domain/arabic-minutes";
import type { ProfileModel } from "@/apps/owner/screens/live-editor/profile-model";
import type { Locale } from "../../onboarding/types";

/** The order the days are shown in, as rows are numbered Monday first. */
export const SATURDAY_FIRST: readonly number[] = [5, 6, 0, 1, 2, 3, 4];

export type DayPick = { days: number[]; value: DayRow };

const openWeek = (model: ProfileModel) => weekDays(model).some((day) => day.ranges.length);

/** What the time boxes show for a day. With no hours at all they are empty: no time is saved that the owner did not set. */
export function valueOf(model: ProfileModel, day: number): DayRow {
  return openWeek(model) ? dayValue(weekDays(model), day) : { open: true, start: "", end: "" };
}

/** The days picked when the screen opens: the most days that share their hours, else every day. */
export function firstPick(model: ProfileModel): DayPick {
  const groups = new Map<string, number[]>();
  weekDays(model).forEach((day, index) => {
    if (!day.ranges.length) return;
    const key = JSON.stringify(day.ranges);
    groups.set(key, [...(groups.get(key) ?? []), index]);
  });
  const days = [...groups.values()].sort((a, b) => b.length - a.length)[0] ?? [0, 1, 2, 3, 4, 5, 6];
  return { days, value: valueOf(model, days[0]!) };
}

/** One time of the two is typed: nothing can be saved from it yet. */
export const halfSet = ({ days, value }: DayPick): boolean => days.length > 0 && value.open && Boolean(value.start) !== Boolean(value.end);

/** `model` with the picked days set and every other day as `base` had it. A week with no open day is no hours at all
 *  (special dates are kept); a new week is on the café's picked clock, Cairo's when none was picked. */
export function writeHours(model: ProfileModel, base: ProfileModel, { days, value }: DayPick): ProfileModel {
  if (days.length && value.open && (!value.start || !value.end)) return model;
  const next = applyDays(model, base, days, value);
  if (!next.openingWeek?.intervals?.length) {
    const cleared: ProfileModel = { ...next, openingHours: [] };
    delete cleared.openingWeek;
    return cleared;
  }
  return { ...next, openingWeek: { ...next.openingWeek, timezone: model.openingWeek?.timezone ?? model.cafeTimeZone ?? DEFAULT_TIMEZONE } };
}

/** `days` (from SATURDAY_FIRST, in its order) as words: neighbours with the same hours read as one run. */
function inWords(model: ProfileModel, days: readonly number[], locale: Locale): string {
  const ar = locale === "ar";
  const week = weekDays(model);
  const runs: Array<{ days: number[]; key: string }> = [];
  for (const day of days) {
    const key = JSON.stringify(week[day]!.ranges);
    const last = runs.at(-1);
    if (last?.key === key && SATURDAY_FIRST.indexOf(day) === SATURDAY_FIRST.indexOf(last.days.at(-1)!) + 1) last.days.push(day); else runs.push({ days: [day], key });
  }
  return runs.map((run) => `${names(run.days, locale)}${ar ? "، " : ", "}${rangesName(week[run.days[0]!]!.ranges, locale)}`).join(ar ? "؛ " : "; ");
}

function names(days: readonly number[], locale: Locale): string {
  const ar = locale === "ar";
  if (days.length === 7) return daysName(0, 6, locale);
  const first = days[0]!, last = days.at(-1)!;
  if (days.length === 1) return DAY_NAMES[locale][first]!;
  const short = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const [from, to] = ar ? [DAY_NAMES.ar[first]!, DAY_NAMES.ar[last]!] : [short[first]!, short[last]!];
  if (days.length === 2) return ar ? `${from} و${to}` : `${from} and ${to}`;
  return ar ? `${from} إلى ${to}` : `${from} to ${to}`;
}

/** Every day with the same hours reads as one run, Saturday first: "Sat to Thu, 8 AM to 1 AM; Friday, Closed". */
export function weekLine(model: ProfileModel, locale: Locale): string {
  const ar = locale === "ar";
  if (!hasHours(model)) return ar ? "لم تُحدد بعد" : "Not set yet";
  if (writtenAnotherWay(model)) return model.openingHours.map((row) => `${row.day} ${row.hours}`).join(ar ? "؛ " : "; ");
  return inWords(model, SATURDAY_FIRST, locale);
}

/** What the days that are not ticked keep, so that unticking a day never reads as closing it. "" when all or none are ticked. */
export function restLine(model: ProfileModel, picked: readonly number[], locale: Locale): string {
  const rest = SATURDAY_FIRST.filter((day) => !picked.includes(day));
  if (!picked.length || !rest.length || writtenAnotherWay(model)) return "";
  const ar = locale === "ar";
  if (!openWeek(model)) {
    const list = rest.map((day) => DAY_NAMES[locale][day]).join(ar ? "، " : ", ");
    return ar ? `الأيام غير المحددة ستظهر مغلقة: ${list}.` : `Unticked days will show as closed: ${list}.`;
  }
  return ar ? `الأيام غير المحددة تبقى كما هي: ${inWords(model, rest, locale)}.` : `Unticked days stay as they are: ${inWords(model, rest, locale)}.`;
}

/** A day so long that it is more likely a slip, in words; "" for any other. Under 20 hours nothing is said. */
export function longDayLine({ open, start, end }: DayRow, locale: Locale): string {
  if (!open || !start || !end) return "";
  const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
  const length = (minutes(end) - minutes(start) + 1440) % 1440 || 1440;
  if (length < 20 * 60) return "";
  const ar = locale === "ar";
  if (length === 1440) return ar ? "مفتوح 24 ساعة. إن كان هذا خطأ، غيّر أحد الوقتين." : "Open 24 hours. If that is wrong, change one of the times.";
  const hours = Math.floor(length / 60), rest = length % 60;
  const [from, to] = [wallTime(start, locale), wallTime(end, locale)];
  const next = end < start;
  if (ar) return `مفتوح ${hours} ساعة${rest ? ` و${arMinutes(rest)}` : ""}، من ${from} حتى ${to}${next ? " في اليوم التالي" : ""}. هل هذا صحيح؟`;
  return `Open ${hours} hours${rest ? ` ${rest} minutes` : ""}, from ${from} until ${to}${next ? " the next day" : ""}. Is that right?`;
}

// Owns what the special menus there are do on the café's days: which still have days to come, what guests get on each day and until when, the
// next run of one, the last day it keeps when it is ended now, and the dates it is left out on. Pure. Excludes which menu wins
// (domain/menu-times.ts) and what is asked (special-menu-manage.ts).
import { BUSINESS_DAY_START_HOUR } from "../domain/catalog-sold-out";
import { siteMenuTimes, specialMenusByDay, type MenuTime } from "../domain/menu-times";
import { shiftDay } from "../domain/order-records";
import { isSkip } from "../domain/special-menu-change";
import { isWholeDay, shownName } from "./special-menu-preview";
import { specialText as words } from "./special-menu-texts";

const YEAR = 365;
/** Days a schedule answer shows after today. */
const AHEAD = 14;

/** A menu of some days or dates, or the only one while it runs; a time that is on every day, such as breakfast, is the usual menu's. */
export const isSpecial = (time: MenuTime): boolean => !isSkip(time) && Boolean(time.only || time.days || time.from || time.to);
export const isOver = (time: MenuTime, date: string): boolean => Boolean(time.to && time.to < date);

/** `date`: the day whose menus guests have now: the calendar's, or after midnight the day before while a menu of that night is still on. */
export interface CafeNow { today: string; date: string; minute: number; opens: number }
const fromYesterday = (time: MenuTime, minute: number) => siteMenuTimes.hours(time, -1).some(([from, to]) => from <= minute && minute < to);
export function cafeNow(times: readonly MenuTime[], { today, opens, timeZone }: { today: string; opens: number; timeZone: string }, now: Date): CafeNow {
  const { min: minute } = siteMenuTimes.state([], null, timeZone, now.getTime()), before = shiftDay(today, -1);
  const night = minute < BUSINESS_DAY_START_HOUR * 60 && menusOn(times, before, before)[0]!.menus.some((time) => fromYesterday(time, minute));
  return { today, date: night ? before : today, minute, opens };
}

/** The special menus of each date, those that are the only one first, whether or not another one takes their hours. */
function menusOn(times: readonly MenuTime[], from: string, to: string): Array<{ date: string; menus: MenuTime[] }> {
  const byId = new Map(times.map((time) => [time.id, time]));
  return specialMenusByDay(times.map((time) => isSpecial(time) ? { ...time, only: true } : time), from, to)
    .map(({ date, menus }) => { const all = menus.map((id) => byId.get(id)!); return { date, menus: [...all.filter((time) => time.only), ...all.filter((time) => !time.only)] }; });
}

const covers = (over: MenuTime, time: MenuTime) => isWholeDay(over) || siteMenuTimes.hours(time, 0).every(([start, end]) => siteMenuTimes.hours(over, 0).some(([from, to]) => from <= start && end <= to));
/** What guests get that day, in words. */
function dayWords(menus: readonly MenuTime[], opens: number): string {
  const seen = menus.reduce<MenuTime[]>((list, time) => list.some((over) => over.only && covers(over, time)) ? list : [...list, time], []);
  const named = (only: boolean) => seen.filter((time) => Boolean(time.only) === only).map((time) => words.named(shownName(time), isWholeDay(time) ? "" : words.hoursOf(time.hours, opens)));
  return words.onThatDay(named(true), !seen.some((time) => time.only && isWholeDay(time)), named(false));
}
export const wordsOn = (times: readonly MenuTime[], date: string, { opens }: Pick<CafeNow, "opens">): string => dayWords(menusOn(times, date, date)[0]!.menus, opens);

/** The next time it runs from `date` on, as its first and last day: a weekly one's days in a row, another's one day. Null when it never does. */
export function nextRun(times: readonly MenuTime[], time: MenuTime, date: string): { from: string; to: string } | null {
  const days = menusOn(times, date, shiftDay(date, YEAR)), at = days.findIndex(({ menus }) => menus.includes(time));
  if (at < 0) return null;
  const most = time.days && time.days.length < 7 ? time.days.length : 1, more = days.slice(at, at + most).findIndex(({ menus }) => !menus.includes(time));
  return { from: days[at]!.date, to: days[at + (more < 0 ? Math.min(most, days.length - at) : more) - 1]!.date };
}

/** The last day left to one that ends now: the one before, and one more when its run of that night is still on. */
export function lastDay({ hours, id, name }: MenuTime, { today, date, minute }: CafeNow): string {
  const before = shiftDay(today, fromYesterday({ id, name, hours }, minute) ? -2 : -1), past = shiftDay(date, -1);
  return before < past ? before : past;
}

/** Today, the next two weeks with equal days together, what comes after them, and the ones that ended. */
export function scheduleWords(times: readonly MenuTime[], cafe: CafeNow): string {
  const { date, opens } = cafe, end = shiftDay(date, AHEAD), special = times.filter(isSpecial), runs: Array<{ from: string; to: string; what: string }> = [];
  for (const { date: day, menus } of menusOn(times, shiftDay(date, 1), end)) {
    const what = dayWords(menus, opens), last = runs.at(-1);
    if (last?.what === what) last.to = day; else runs.push({ from: day, to: day, what });
  }
  const later = special.filter((time) => time.from && time.from > end), over = special.filter((time) => isOver(time, date));
  return [words.todayRuns(date, wordsOn(times, date, cafe)), words.nextDays(AHEAD), ...runs.map(({ from, to, what }) => words.runs(words.range(from, to), what)),
    ...(later.length ? [words.later, ...later.map((time) => words.runs(words.when(time), words.named(shownName(time))))] : []), ...(over.length ? [words.ended(over.map(shownName))] : [])].join("\n");
}

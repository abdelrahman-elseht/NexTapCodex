// Owns what a special menu starts from, for the bot and the owner app: the occasions, the name and the next dates of each, the week days that
// dates leave out, and the menus of its own rank it meets. Pure. Excludes the calendar (occasion-dates.ts) and the questions.
import { shiftDay, weekdayOf } from "./cafe-day";
import { MAX_MENU_TIME_NAME, specialMenuClashes, type MenuTime } from "./menu-times";
import type { DateSpan, HijriOccasion } from "./occasion-dates";

export type Occasion = HijriOccasion | "christmas" | "days" | "dates";
export const WEEKEND: readonly number[] = [5, 6];
/** December 25 and January 7, as month and day. */
export const CHRISTMAS = [[12, 25], [1, 7]] as const;

const dayIn = (language: string, index: number) => new Intl.DateTimeFormat(language, { timeZone: "UTC", weekday: "long" }).format(new Date(`2027-01-0${3 + index}`));   // January 3, 2027 is a Sunday
const NAMES: Partial<Record<Occasion, { ar: string; en: string }>> = { ramadan: { ar: "منيو رمضان", en: "Ramadan menu" }, last_ten: { ar: "منيو العشر الأواخر", en: "Last ten days menu" },
  fitr: { ar: "منيو عيد الفطر", en: "Eid al-Fitr menu" }, adha: { ar: "منيو عيد الأضحى", en: "Eid al-Adha menu" }, christmas: { ar: "منيو الكريسماس", en: "Christmas menu" } };
/** The name until the owner types another. */
export const occasionName = (occasion: Occasion | undefined, on: readonly number[] = []): { ar: string; en: string } => NAMES[occasion!] ?? (on.join() === WEEKEND.join() ? { ar: "منيو الويكند", en: "Weekend menu" }
  : on.length === 1 ? { ar: `منيو ${dayIn("ar-EG", on[0]!)}`, en: `${dayIn("en", on[0]!)} menu` } : { ar: "منيو خاص", en: "Special menu" });
/** The name of the time that leaves a weekly one out (special-menu-change.ts). */
export const skipName = (name: string): { ar: string; en: string } => ({ ar: `إجازة ${name}`.slice(0, MAX_MENU_TIME_NAME), en: "Special menu day off" });

/** The next run of these week days that starts after today, as its first and last date. */
export function nextTime(days: readonly number[], today: string): DateSpan {
  let from = shiftDay(today, 1);
  while (!days.includes(weekdayOf(from)) || (days.length < 7 && days.includes(weekdayOf(shiftDay(from, -1))))) from = shiftDay(from, 1);
  return { from, to: Array.from({ length: 7 }, (_, at) => shiftDay(from, at)).filter((date) => days.includes(weekdayOf(date))).at(-1)! };
}

/** The week days a menu of these dates keeps: none when the dates hold no other, as next Friday alone. */
export function daysWithin(days: number[] | undefined, from: string | undefined, to: string | undefined): number[] | undefined {
  const all = from && to && Array.from({ length: 7 }, (_, at) => shiftDay(from, at)).every((date) => date > to || days?.includes(weekdayOf(date)));
  return all ? undefined : days;
}

/** The special menus of its own rank it meets from `from` on, each with the first date: the owner says which runs. */
export const rivalsOf = (others: readonly MenuTime[], mine: MenuTime, from: string): Array<{ id: string; date: string }> => specialMenuClashes([...others, mine], from)
  .flatMap(({ date, menus }) => menus.includes(mine.id) ? [{ date, id: menus.find((id) => id !== mine.id)! }] : []);
/** Its place in the list of the others when they win over it. */
export const placeUnder = (others: readonly MenuTime[], rivals: ReadonlyArray<{ id: string }>): number => Math.min(...rivals.map(({ id }) => others.findIndex((one) => one.id === id)));

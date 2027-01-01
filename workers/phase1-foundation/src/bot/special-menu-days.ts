// Owns how the bot says what the special menus do on the café's days: what guests get on one day, and the coming two weeks. Pure. Excludes the
// days themselves (domain/special-menu-days.ts) and what is asked (special-menu-manage.ts).
import type { MenuTime } from "../domain/menu-times";
import { DAYS_AHEAD, daysAhead, isOver, isSpecial, isWholeDay, laterMenus, menusOf, type CafeNow, type DayMenus } from "../domain/special-menu-days";
import { shownName } from "./special-menu-preview";
import { specialText as words } from "./special-menu-texts";

/** What guests get that day, in words. */
const dayWords = ({ alone, usual, added }: DayMenus, opens: number): string => {
  const named = (menus: readonly MenuTime[]) => menus.map((time) => words.named(shownName(time), isWholeDay(time) ? "" : words.hoursOf(time.hours, opens)));
  return words.onThatDay(named(alone), usual, named(added));
};
export const wordsOn = (times: readonly MenuTime[], date: string, { opens }: Pick<CafeNow, "opens">): string => dayWords(menusOf(times, date), opens);

/** Today, the next two weeks with equal days together, what comes after them, and the ones that ended. */
export function scheduleWords(times: readonly MenuTime[], cafe: CafeNow): string {
  const { date, opens } = cafe, later = laterMenus(times, date), over = times.filter((time) => isSpecial(time) && isOver(time, date));
  return [words.todayRuns(date, wordsOn(times, date, cafe)), words.nextDays(DAYS_AHEAD), ...daysAhead(times, date, (menus) => dayWords(menus, opens)).map(({ from, to, what }) => words.runs(words.range(from, to), what)),
    ...(later.length ? [words.later, ...later.map((time) => words.runs(words.when(time), words.named(shownName(time))))] : []), ...(over.length ? [words.ended(over.map(shownName))] : [])].join("\n");
}

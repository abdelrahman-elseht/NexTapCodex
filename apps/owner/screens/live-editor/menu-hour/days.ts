// The hour slider's arithmetic: the café's day and minute now, the days the picker offers when the menu differs by day, and the
// slider's two ends. Whether a time is on is never decided here: the preview asks the shared rule (menu-times.js). Pure.
import { axisOf, openWeek, stretches, viewsOf, type HoursContent, type Range } from "@/apps/owner/screens/catalog/menu-times/day";
import { siteMenuTimes, type MenuTime } from "@/workers/phase1-foundation/src/domain/menu-times";

export type PreviewDay = { key: string; date: string; /** Set for a period with dates of its own. */ from?: string | undefined; to?: string | undefined };

const addDays = (date: string, days: number) => new Date(Date.parse(date) + days * 86_400_000).toISOString().slice(0, 10);
export const weekdayOf = (date: string): number => new Date(date).getUTCDay();

/** The café's day and minute now. After midnight, while the day before is still open, it is still that day (a minute past 1440). */
export function cafeNow(zone: string, hours: HoursContent, at = Date.now()): { date: string; minute: number } {
  const { day, min } = siteMenuTimes.state([], null, zone, at);
  const before = addDays(day, -1);
  const open = openWeek(hours, before)?.[weekdayOf(before)];
  return open?.some(([start, end]) => start <= min + 1440 && min + 1440 < end) ? { date: before, minute: min + 1440 } : { date: day, minute: min };
}

/** Today first; the next six days when a time keeps to week days; then each coming period with its own dates, and normal days while
 *  today is inside one. Only today: the menu does not differ by day, and there is nothing to pick. */
export function previewDays(times: readonly MenuTime[], today: string): PreviewDay[] {
  const days: PreviewDay[] = [{ key: "today", date: today }];
  if (times.some((time) => !(time.to && time.to < today) && time.days && time.days.length < 7)) {
    for (let k = 1; k < 7; k++) days.push({ key: addDays(today, k), date: addDays(today, k) });
  }
  const periods = viewsOf(times, today).slice(1);
  for (const { key, from, to } of periods) if (from && from > today) days.push({ key, date: from, from, to });
  const inside = (date: string) => periods.find((one) => (one.from ?? "") <= date && date <= (one.to ?? "9999"));
  let normal = today;
  for (let period = inside(normal); period?.to; period = inside(normal)) normal = addDays(period.to, 1);
  if (normal !== today && !inside(normal)) days.push({ key: "normal", date: normal });
  return days;
}

/** The slider's ends on a date: from opening to closing that day, past midnight where it closes then. A day the café is closed takes
 *  the whole week's; with no opening hours, the ends hold the times. */
export function sliderEnds(hours: HoursContent, times: readonly MenuTime[], date: string): Range {
  const week = openWeek(hours, date);
  const day = week?.[weekdayOf(date)];
  const open = day?.length ? day : week?.flat();
  return open?.length ? axisOf([open], []) : axisOf(null, times.flatMap(stretches));
}

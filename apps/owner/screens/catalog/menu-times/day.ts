// Owns the Menu times page's arithmetic on the day: the café's opening hours by week day, the bar's ends, which dates the
// switch above it offers, a time that runs while the café is closed, and an open stretch when nothing can be ordered.
// Whether a time is on is never decided here: that is the shared rule (public/profile-assets/site/menu-times.js). Pure.
import { siteMenuTimes, type MenuTime } from "@/workers/phase1-foundation/src/domain/menu-times";
import { isSkip } from "@/workers/phase1-foundation/src/domain/special-menu-change";
import { openingParts } from "@/workers/phase1-foundation/src/profile-ui/site/opening-schedule";
import type { BusinessProfileViewModel } from "@/workers/phase1-foundation/src/profile-ui/profile-view-model";
import { BUSINESS_DAY_START_HOUR } from "@/workers/phase1-foundation/src/domain/cafe-day";
import { noGuestPrice, type CatalogDraft } from "../catalog-model";

const DAY = 1440;
/** Minutes after midnight, [start, end); past 1440 is the next day. */
export type Range = [number, number];
/** Opening hours by week day, 0 Sunday. */
export type Week = Range[][];
export type HoursContent = Partial<Pick<BusinessProfileViewModel, "openingHours" | "openingWeek" | "openingExceptions">>;

export function merge(ranges: readonly Range[]): Range[] {
  const merged: Range[] = [];
  for (const [start, end] of [...ranges].sort((a, b) => a[0] - b[0])) {
    const last = merged[merged.length - 1];
    if (last && start <= last[1]) last[1] = Math.max(last[1], end);
    else merged.push([start, end]);
  }
  return merged;
}
/** What of `from` none of `taken` covers. */
function without(from: Range, taken: readonly Range[]): Range[] {
  const left: Range[] = [];
  let at = from[0];
  for (const [start, end] of merge(taken)) {
    if (end <= at || start >= from[1]) continue;
    if (start > at) left.push([at, start]);
    at = end;
  }
  if (at < from[1]) left.push([at, from[1]]);
  return left;
}
const both = (a: readonly Range[], b: readonly Range[]): Range[] => a.flatMap(([from, to]) =>
  b.flatMap(([start, end]): Range[] => Math.max(from, start) < Math.min(to, end) ? [[Math.max(from, start), Math.min(to, end)]] : []));

const past = (start: number, end: number): Range => [start, end > start ? end : end + DAY];
export const stretches = (time: Pick<MenuTime, "hours">): Range[] => time.hours.map(([start, end]) => past(start, end));

/** The café's hours by week day, read as the guest page reads them; special hours for `date` replace the week. Null: not known. */
export function openWeek(hours: HoursContent, date?: string): Week | null {
  const parts = openingParts({ openingHours: hours.openingHours ?? [], ...(hours.openingWeek ? { openingWeek: hours.openingWeek } : {}),
    ...(hours.openingExceptions ? { openingExceptions: hours.openingExceptions } : {}) } as BusinessProfileViewModel);
  const special = date ? parts.x.find(([from, to]) => from <= date && date <= to) : undefined;
  if (special) return Array.from({ length: 7 }, () => merge(special[2].map(([start, end]) => past(start, end))));
  if (!parts.week?.length) return null;
  return Array.from({ length: 7 }, (_, day) => merge(parts.week!.filter((row) => row[0] === day).map(([, start, end]) => past(start, end))));
}

/** The minute the café's day starts on: the earliest it opens in the week (bot/report-numbers.ts readCafeDay), so a night past midnight still
 *  belongs to the day before. */
export const dayStart = (hours: HoursContent): number => {
  const opens = openWeek(hours)?.flat().map(([start]) => start) ?? [];
  return opens.length ? Math.min(...opens) : BUSINESS_DAY_START_HOUR * 60;
};

/** The bar's two ends: a day that holds the opening hours and every time, starting after the longest quiet stretch. */
export function axisOf(open: Week | null, times: readonly Range[]): Range {
  const all: Range[] = [...(open ? open.flat() : [[360, 1440] as Range]), ...times];
  const around = merge(all.flatMap(([start, end]): Range[] => {
    const from = ((start % DAY) + DAY) % DAY, to = from + Math.min(end - start, DAY);
    return to <= DAY ? [[from, to]] : [[from, DAY], [0, to - DAY]];
  }));
  let best: { from: number; to: number; size: number } | null = null;
  around.forEach(([, end], at) => {
    const next = at + 1 < around.length ? around[at + 1]![0] : around[0]![0] + DAY;
    if (next - end > (best?.size ?? 0)) best = { from: next % DAY, to: end, size: next - end };
  });
  if (!best) { const from = around[0]?.[0] ?? 0; return [from, from + DAY]; }
  const { from, to } = best as { from: number; to: number };
  return [from, to > from ? to : to + DAY];
}

/** The parts of a stretch that fall on the bar, moved a day where that is where they stand. */
export const onAxis = ([start, end]: Range, [from, to]: Range): Range[] =>
  merge([-DAY, 0, DAY].flatMap((shift) => both([[start + shift, end + shift]], [[from, to]])));

/** The hours on the bar when the café is closed on every day of the week. */
export const closedOn = (open: Week, axis: Range): Range[] => without(axis, open.flat().flatMap((range) => onAxis(range, axis)));

export type View = { key: string; from?: string | undefined; to?: string | undefined };
/** A time whose dates are still ahead or will end; one that only started on a past date is normal now. */
const temporary = (time: MenuTime, today: string) => time.to ? time.to >= today : Boolean(time.from && time.from > today);

/** "Normal days", then each period with dates of its own that is running or coming; the dates a weekly menu is left out on are none. */
export function viewsOf(times: readonly MenuTime[], today: string): View[] {
  const periods = new Map(times.filter((time) => !isSkip(time) && temporary(time, today)).map((time) => [`${time.from ?? ""}|${time.to ?? ""}`, time]));
  return [{ key: "normal" }, ...[...periods].sort(([a], [b]) => a.localeCompare(b)).map(([key, time]) => ({ key, from: time.from, to: time.to }))];
}
/** The period today is in, else normal days. */
export const todaysView = (views: readonly View[], today: string): View =>
  views.find((view) => view.key !== "normal" && (view.from ?? "") <= today && today <= (view.to ?? "9999")) ?? views[0]!;

export function runsIn(time: MenuTime, view: View, today: string): boolean {
  if (view.key === "normal") return !time.to && !(time.from && time.from > today);
  return (time.from ?? "") <= (view.to ?? "9999") && (view.from ?? "") <= (time.to ?? "9999");
}
/** The times another one stops in this view. */
export const stoppedIn = (times: readonly MenuTime[], view: View, today: string): Set<string> =>
  new Set(times.filter((time) => runsIn(time, view, today)).flatMap((time) => time.stops ?? []));

export type Gap = { day: number; from: number; to: number };
/** A Sunday, long before any menu's dates: the shared rule is asked about a week from here. */
const SUNDAY = Date.UTC(2023, 0, 1);

/** The open stretches of a week when no item guests see can be ordered. An item on none of the draft's times, by its own choice, counts as off:
 *  the page leaves special menus out of the draft, and their days are said apart. */
export function emptyHours(draft: CatalogDraft, view: View, week: Week, today: string): Gap[] {
  const sections = draft.categories.map((category) => ({ id: category.id, ...(category.times ? { times: category.times } : {}) }));
  const known = new Set(sections.map((section) => section.id));
  const followed = new Map<string, string[]>();
  for (const product of draft.products) {
    if (!product.visible || noGuestPrice(product) || !product.categoryIds?.some((id) => known.has(id))) continue;
    const ids = siteMenuTimes.of({ categoryIds: product.categoryIds, ...(product.times ? { times: product.times } : {}) }, sections);
    if (!ids) return [];
    if (!ids.some((id) => draft.menuTimes?.some((time) => time.id === id))) continue;
    followed.set(ids.join(), ids);
  }
  if (!followed.size) return [];
  // The view's dates are taken as read: a time that runs in it loses them, any other never runs.
  const times = (draft.menuTimes ?? []).map((time): MenuTime => {
    const plain = { ...time };
    delete plain.from; delete plain.to;
    return runsIn(time, view, today) ? plain : { ...plain, to: "1970-01-01" };
  });
  return week.flatMap((open, day) => open.flatMap((range) => {
    let empty: Range[] = [range];
    for (const ids of followed.values()) {
      const off: Range[] = [];
      for (let at = range[0]; at < range[1];) {
        const state = siteMenuTimes.state(times, ids, "UTC", SUNDAY + ((7 + day) * DAY + at) * 60_000);
        const midnight = Math.floor(at / DAY) * DAY;
        if (state.on) { at = state.ends === null ? range[1] : midnight + state.ends; continue; }
        const next = state.starts === null ? range[1] : midnight + state.starts;
        off.push([at, Math.min(next, range[1])]);
        at = next;
      }
      empty = both(empty, off);
      if (!empty.length) break;
    }
    return empty.map(([from, to]) => ({ day, from, to }));
  }));
}

export type Outside = { kind: "before" | "after" | "during" | "outside"; /** When the café opens, or closes. */ at?: number };
/** Says when a time runs while the café is closed. Days the café does not open at all are left out, unless it runs on no other. */
export function outsideHours(time: MenuTime, week: Week): Outside | null {
  const days = time.days ?? [0, 1, 2, 3, 4, 5, 6];
  const open = days.filter((day) => week[day]!.length).sort((a, b) => a - b);
  if (!open.length) return week.some((day) => day.length) ? { kind: "outside" } : null;
  for (const day of open) {
    const cover = merge([-1, 0, 1].flatMap((step) => week[(day + step + 7) % 7]!.map(([start, end]): Range => [start + step * DAY, end + step * DAY])));
    for (const range of stretches(time)) {
      const left = without(range, cover);
      if (!left.length) continue;
      const [first] = left, last = left[left.length - 1]!;
      if (first![0] === range[0] && first![1] === range[1]) return { kind: "outside" };
      if (first![0] === range[0]) return { kind: "before", at: first![1] };
      if (last[1] === range[1]) return { kind: "after", at: last[0] };
      return { kind: "during" };
    }
  }
  return null;
}

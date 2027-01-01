// Owns menu times (owner, Dec 30; tier 3): a named time such as breakfast, with week days, hours, first and last dates and the times it stops
// on those dates; which sections and items follow it; the check on what an owner saves; what a published page keeps of it; and, for an order,
// whether an item is served at the asked moment. Whether a time is on is the guest page's own script, loaded here, so the phone and the server
// share one rule (public/profile-assets/site/menu-times.js). Also special menus (owner, Jan 1): a time with `only`, what it meets and which one
// runs on which day. Excludes storage (catalog.ts), prices (order-pricing.ts) and the guest's words.
//
// Map: MenuTime, siteMenuTimes, USUAL, validateMenuTimes, savedMenuTimes, publishedMenuTimes, withoutMenuTimes, specialMenusByDay, hoursMeet, specialMenuClashes, servedAt.
import "../../public/profile-assets/site/open-status.js";
import "../../public/profile-assets/site/menu-times.js";
import { DomainError } from "./errors";

export type MenuTime = {
  id: string;
  name: { en?: string; ar?: string };
  /** Week days it runs, 0 Sunday to 6 Saturday; absent means every day. */
  days?: number[];
  /** Minutes after midnight, [start, end); an end at or before its start runs past midnight and counts as the day it started on. */
  hours: Array<[number, number]>;
  /** First and last date (YYYY-MM-DD, both included). */
  from?: string;
  to?: string;
  /** Times that do not run on this one's dates (a Ramadan menu that stops breakfast). */
  stops?: string[];
  /** A special menu: during its hours nothing else is served. Which one wins where two meet: the top of the script. */
  only?: true;
};
/** What follows a time. A section: ids, absent is all day. An item: ids, [] is all day, absent is the same as its sections. USUAL among the
 * ids: also served as it always is, so [USUAL, friday] is a usual dish that is on the Friday menu too, and [friday] one for Fridays alone. */
type Timed = { id: string; times?: string[] };
export type MenuTimeState = { on: boolean; ends: number | null; starts: number | null; id: string | null; day: string; min: number; only?: string | null };
/** The shared rule; its shapes are described at the top of the script. */
export const siteMenuTimes = (globalThis as unknown as { SiteMenuTimes: {
  of(product: { times?: string[]; categoryIds?: string[] }, categories: readonly Timed[], times?: readonly MenuTime[]): string[] | null;
  state(times: readonly MenuTime[], ids: readonly string[] | null, timeZone: string, ms: number): MenuTimeState;
  specials(times: readonly MenuTime[], date: string): MenuTime[];
  span(time: MenuTime): number;
  hours(time: MenuTime, day: number): Array<[number, number, string]>;
  USUAL: string;
} }).SiteMenuTimes;
export const { USUAL } = siteMenuTimes;

export const MAX_MENU_TIMES = 20;
export const MAX_MENU_TIME_HOURS = 6;
export const MAX_MENU_TIME_NAME = 40;
const ID = /^[a-z0-9-]{1,24}$/;
const DAY_MS = 86_400_000;
/** What a published page has in place of the special menus that ended, for what was on those alone: a time that is over for good. */
const ENDED: MenuTime = { id: "ended", name: { en: "Special menu", ar: "قائمة خاصة" }, hours: [[0, 0]], to: "2000-01-01" };
/** Days after a special menu's last date until a page leaves it out: its last night is then over in every time zone. */
const ENDED_DAYS = 3;
const isInt = (value: unknown, min: number, max: number) => Number.isInteger(value) && (value as number) >= min && (value as number) <= max;
const isDate = (value: unknown) => typeof value === "string" && /^\d{4}-\d\d-\d\d$/.test(value) && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().startsWith(value);
const isIds = (value: unknown): value is string[] => Array.isArray(value) && value.length <= MAX_MENU_TIMES && new Set(value).size === value.length && value.every((id) => typeof id === "string" && ID.test(id));

/** Throws invalid_menu_times (400) unless `value` is a list of times an owner may save, each named in the page's language. */
export function validateMenuTimes(value: unknown, language: "en" | "ar"): asserts value is MenuTime[] {
  const fail = (): never => { throw new DomainError("invalid_menu_times", 400); };
  if (!Array.isArray(value) || value.length > MAX_MENU_TIMES) return fail();
  const ids = value.map((time) => (time as { id?: unknown } | null)?.id);
  if (!isIds(ids) || ids.includes(USUAL) || ids.includes(ENDED.id)) fail();
  for (const time of value as Array<Record<string, unknown>>) {
    if (Object.keys(time).some((key) => !["id", "name", "days", "hours", "from", "to", "stops", "only"].includes(key))) fail();
    const { name, days, hours, from, to, stops, only } = time;
    if (only !== undefined && only !== true) fail();
    if (!name || typeof name !== "object" || Array.isArray(name) || !(name as Record<string, unknown>)[language]
      || Object.entries(name).some(([key, text]) => (key !== "en" && key !== "ar") || typeof text !== "string" || !text.trim() || text.length > MAX_MENU_TIME_NAME)) fail();
    if (days !== undefined && (!Array.isArray(days) || !days.length || new Set(days).size !== days.length || !days.every((day) => isInt(day, 0, 6)))) fail();
    if (!Array.isArray(hours) || !hours.length || hours.length > MAX_MENU_TIME_HOURS
      || !hours.every((pair) => Array.isArray(pair) && pair.length === 2 && pair.every((minute) => isInt(minute, 0, 1439)))) fail();
    if ((from !== undefined && !isDate(from)) || (to !== undefined && !isDate(to)) || (from !== undefined && to !== undefined && (from as string) > (to as string))) fail();
    // without a date it would stop the others for good
    if (stops !== undefined && (!isIds(stops) || !stops.length || (from === undefined && to === undefined) || stops.some((id) => id === time.id || !(ids as unknown[]).includes(id)))) fail();
  }
}

/** `times` as a save sends it: absent keeps what is stored under that id, null clears it. */
type Sent = { id: string; times?: string[] | null | undefined };
export type StoredMenuTimes = { menuTimes: MenuTime[]; categories: Timed[]; products: Timed[] };
const same = (a: readonly string[] | undefined, b: readonly string[] | undefined) => a === b || Boolean(a && b && a.length === b.length && a.every((id) => b.includes(id)));

/**
 * What a menu save stores: the times and what each section and item follows. `changed`: the owner changed a time or what follows one (Pro);
 * a section or item new to the menu with the same times as one already there is a copy, not a change. A time that is gone leaves the lists it
 * was in; one that was all a section or item had needs an answer for it first (menu_time_in_use, with their ids).
 */
export function savedMenuTimes(stored: StoredMenuTimes, input: { menuTimes?: MenuTime[] | undefined; categories: readonly Sent[]; products: readonly Sent[] }) {
  const menuTimes = input.menuTimes ?? stored.menuTimes;
  const known = new Set([USUAL, ...menuTimes.map((time) => time.id)]), had = new Set(stored.menuTimes.map((time) => time.id));
  let changed = Boolean(input.menuTimes) && JSON.stringify(menuTimes) !== JSON.stringify(stored.menuTimes);
  const lost = { categories: [] as string[], products: [] as string[] };
  const follow = (kind: "categories" | "products") => {
    const before = new Map(stored[kind].map((record) => [record.id, record.times]));
    return new Map(input[kind].flatMap(({ id, times }) => {
      let wanted = times === undefined ? before.get(id) : times ?? undefined;
      if (wanted && (!isIds(wanted) || wanted.some((time) => !known.has(time) && !had.has(time)))) throw new DomainError("invalid_menu_times", 400);
      if (wanted?.length) {
        const left = wanted.filter((time) => known.has(time));
        if (!left.length) lost[kind].push(id);
        wanted = left.every((time) => time === USUAL) ? undefined : left;   // as its sections, which an absent list says
      }
      if (kind === "categories" && !wanted?.length) wanted = undefined;
      if (times !== undefined && !same(wanted, before.get(id)) && (before.has(id) || !stored[kind].some((record) => same(record.times, wanted)))) changed = true;
      return wanted ? [[id, wanted] as const] : [];
    }));
  };
  const categories = follow("categories"), products = follow("products");
  if (lost.categories.length || lost.products.length) throw new DomainError("menu_time_in_use", 422, undefined, lost);
  return { menuTimes, categories, products, changed };
}

type Following = { times?: string[] };
type Menu = { menuTimes?: MenuTime[]; categories: readonly Following[]; products: readonly Following[] };
/**
 * The times a published page needs: the ones a section or item on it follows, and the ones that stop those. Absent when there are none.
 * A special menu that is over by `now` is left out (the saved menu keeps it, for other dates); then come also the categories and products,
 * in which what was on such menus alone follows ENDED: a list of unknown times would read as all day.
 */
export function publishedMenuTimes<C extends Following, P extends Following>(menu: { menuTimes?: MenuTime[]; categories: readonly C[]; products: readonly P[] }, now = Date.now()): { menuTimes?: MenuTime[]; categories?: C[]; products?: P[] } {
  const over = new Set((menu.menuTimes ?? []).filter((time) => time.only && time.to && Date.parse(time.to) + ENDED_DAYS * DAY_MS < now).map((time) => time.id));
  if (over.size) {
    const left = <R extends Following>(record: R): R => {
      if (!record.times?.some((id) => over.has(id))) return record;
      const times = record.times.filter((id) => !over.has(id));
      return { ...record, times: times.length ? times : [ENDED.id] };
    };
    const rest = { categories: menu.categories.map(left), products: menu.products.map(left) };
    return { ...rest, ...publishedMenuTimes({ ...rest, menuTimes: [...menu.menuTimes!.filter((time) => !over.has(time.id)), ENDED] }, now) };
  }
  const used = new Set([...menu.categories, ...menu.products].flatMap((record) => record.times ?? []));
  const kept = (menu.menuTimes ?? []).flatMap(({ stops, ...time }) => {
    const needed = stops?.filter((id) => used.has(id)) ?? [];
    return used.has(time.id) || needed.length ? [{ ...time, ...(needed.length ? { stops: needed } : {}) }] : [];
  });
  return kept.length ? { menuTimes: kept } : {};
}

/** The menu with every section and item all day, for a plan without menu times. The saved menu keeps them. */
export function withoutMenuTimes<T extends Menu>(menu: T): T {
  const plain = <R extends { times?: string[] }>(record: R): R => { const rest = { ...record }; delete rest.times; return rest; };
  const rest = { ...menu, categories: menu.categories.map(plain), products: menu.products.map(plain) };
  delete rest.menuTimes;
  return rest;
}

/** The special menus that run on each date from `from` to `to` (both included, a year at most), the one that wins first: the others show only
 * outside its hours, and are back when it ends. None: the usual menu. */
export function specialMenusByDay(times: readonly MenuTime[], from: string, to: string): Array<{ date: string; menus: string[] }> {
  const start = Date.parse(from), days = Math.min(366, Math.round((Date.parse(to) - start) / DAY_MS) + 1);
  return Array.from({ length: Math.max(0, days) }, (_, n) => {
    const date = new Date(start + n * DAY_MS).toISOString().slice(0, 10);
    return { date, menus: siteMenuTimes.specials(times, date).map((time) => time.id) };
  });
}

/** Whether two times have hours in common on one day. */
export const hoursMeet = (a: MenuTime, b: MenuTime): boolean => {
  const other = siteMenuTimes.hours(b, 0);
  return siteMenuTimes.hours(a, 0).some(([start, end]) => other.some(([from, to]) => start < to && from < end));
};

/** Special menus that meet with nothing to say which is the more specific: both with week days only or the same length of dates, and hours in
 * common. Each pair once, the one that wins first, with its first date from `from` on, within a year. For the owner to settle. */
export function specialMenuClashes(times: readonly MenuTime[], from: string): Array<{ date: string; menus: [string, string] }> {
  const found = new Map<string, { date: string; menus: [string, string] }>();
  const byId = new Map(times.map((time) => [time.id, time]));
  for (const { date, menus } of specialMenusByDay(times, from, new Date(Date.parse(from) + 365 * DAY_MS).toISOString().slice(0, 10))) {
    menus.forEach((first, at) => menus.slice(at + 1).forEach((second) => {
      const [a, b] = [byId.get(first)!, byId.get(second)!], key = `${first} ${second}`;
      if (found.has(key) || siteMenuTimes.span(a) !== siteMenuTimes.span(b)) return;
      if (hoursMeet(a, b)) found.set(key, { date, menus: [first, second] });
    }));
  }
  return [...found.values()];
}

/** Why an item is not served: the time it starts with next (its first one when it never does), and when, on the café's clock ("YYYY-MM-DDTHH:MM").
 * `only`: the item has no time of its own; `name` is the special menu that is on in its place, and `next` when the item is back. */
export type OffTime = { name: MenuTime["name"]; next: string | null; only?: true };
/** `late`: an order for now, still taken this long after the end; one for a chosen time is judged by that time alone. */
export type MenuMoment = { at: number; late: boolean };
export const MENU_TIME_LATE_MS = 15 * 60_000;

/** The check of one order's items at its moment: null when the item is served. A menu without times costs nothing. */
export function servedAt(menu: { menuTimes: readonly MenuTime[]; categories: readonly Timed[] }, timeZone: string, moment: MenuMoment) {
  const answers = new Map<string, OffTime | null>();
  const { menuTimes } = menu, special = menuTimes.some((time) => time.only);
  const judge = (ids: string[] | null): OffTime | null => {
    let zone = timeZone;
    try { new Intl.DateTimeFormat("en", { timeZone: zone }); } catch { zone = "Africa/Cairo"; }
    const state = siteMenuTimes.state(menuTimes, ids, zone, moment.at);
    // one millisecond less, so the end's own minute + 15 is still taken
    if (state.on || (moment.late && siteMenuTimes.state(menuTimes, ids, zone, moment.at - MENU_TIME_LATE_MS - 1).on)) return null;
    const own = state.id ?? (ids?.includes(USUAL) ? undefined : ids?.find((id) => menuTimes.some((known) => known.id === id)));
    const time = menuTimes.find((one) => one.id === (own ?? state.only))!;
    return { ...(own ? {} : { only: true }), name: time.name, next: state.starts === null ? null : new Date(Date.parse(state.day) + state.starts * 60_000).toISOString().slice(0, 16) };
  };
  return (product: { times?: string[]; categoryIds?: string[] }): OffTime | null => {
    const ids = menuTimes.length ? siteMenuTimes.of(product, menu.categories, menuTimes) : null;
    if (!ids && !special) return null;
    const key = ids?.join() ?? "";
    if (!answers.has(key)) answers.set(key, judge(ids));
    return answers.get(key)!;
  };
}

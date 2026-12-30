// Owns menu times (owner, Dec 30; tier 3): a named time such as breakfast, with week days, hours, first and last dates and the times it stops
// on those dates; which sections and items follow it; the check on what an owner saves; what a published page keeps of it; and, for an order,
// whether an item is served at the asked moment. Whether a time is on is the guest page's own script, loaded here, so the phone and the server
// share one rule (public/profile-assets/site/menu-times.js). Excludes storage (catalog.ts), prices (order-pricing.ts) and the guest's words.
//
// Map: MenuTime, siteMenuTimes, validateMenuTimes, savedMenuTimes, publishedMenuTimes, withoutMenuTimes, servedAt.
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
};
/** What follows a time. A section: ids, absent is all day. An item: ids, [] is all day, absent is the same as its sections. */
type Timed = { id: string; times?: string[] };
export type MenuTimeState = { on: boolean; ends: number | null; starts: number | null; id: string | null; day: string; min: number };
/** The shared rule; its shapes are described at the top of the script. */
export const siteMenuTimes = (globalThis as unknown as { SiteMenuTimes: {
  of(product: { times?: string[]; categoryIds?: string[] }, categories: readonly Timed[]): string[] | null;
  state(times: readonly MenuTime[], ids: readonly string[] | null, timeZone: string, ms: number): MenuTimeState;
} }).SiteMenuTimes;

export const MAX_MENU_TIMES = 20;
export const MAX_MENU_TIME_HOURS = 6;
export const MAX_MENU_TIME_NAME = 40;
const ID = /^[a-z0-9-]{1,24}$/;
const isInt = (value: unknown, min: number, max: number) => Number.isInteger(value) && (value as number) >= min && (value as number) <= max;
const isDate = (value: unknown) => typeof value === "string" && /^\d{4}-\d\d-\d\d$/.test(value) && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().startsWith(value);
const isIds = (value: unknown): value is string[] => Array.isArray(value) && value.length <= MAX_MENU_TIMES && new Set(value).size === value.length && value.every((id) => typeof id === "string" && ID.test(id));

/** Throws invalid_menu_times (400) unless `value` is a list of times an owner may save, each named in the page's language. */
export function validateMenuTimes(value: unknown, language: "en" | "ar"): asserts value is MenuTime[] {
  const fail = (): never => { throw new DomainError("invalid_menu_times", 400); };
  if (!Array.isArray(value) || value.length > MAX_MENU_TIMES) return fail();
  const ids = value.map((time) => (time as { id?: unknown } | null)?.id);
  if (!isIds(ids)) fail();
  for (const time of value as Array<Record<string, unknown>>) {
    if (Object.keys(time).some((key) => !["id", "name", "days", "hours", "from", "to", "stops"].includes(key))) fail();
    const { name, days, hours, from, to, stops } = time;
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
  const known = new Set(menuTimes.map((time) => time.id)), had = new Set(stored.menuTimes.map((time) => time.id));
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
        wanted = left;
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

type Menu = { menuTimes?: MenuTime[]; categories: ReadonlyArray<{ times?: string[] }>; products: ReadonlyArray<{ times?: string[] }> };
/** The times a published page needs: the ones a section or item on it follows, and the ones that stop those. Absent when there are none. */
export function publishedMenuTimes(menu: Menu): { menuTimes?: MenuTime[] } {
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

/** Why an item is not served: the time it starts with next (its first one when it never does), and when, on the café's clock ("YYYY-MM-DDTHH:MM"). */
export type OffTime = { name: MenuTime["name"]; next: string | null };
/** `late`: an order for now, still taken this long after the end; one for a chosen time is judged by that time alone. */
export type MenuMoment = { at: number; late: boolean };
export const MENU_TIME_LATE_MS = 15 * 60_000;

/** The check of one order's items at its moment: null when the item is served. A menu without times costs nothing. */
export function servedAt(menu: { menuTimes: readonly MenuTime[]; categories: readonly Timed[] }, timeZone: string, moment: MenuMoment) {
  const answers = new Map<string, OffTime | null>();
  const { menuTimes } = menu;
  const judge = (ids: string[]): OffTime | null => {
    let zone = timeZone;
    try { new Intl.DateTimeFormat("en", { timeZone: zone }); } catch { zone = "Africa/Cairo"; }
    const state = siteMenuTimes.state(menuTimes, ids, zone, moment.at);
    // one millisecond less, so the end's own minute + 15 is still taken
    if (state.on || (moment.late && siteMenuTimes.state(menuTimes, ids, zone, moment.at - MENU_TIME_LATE_MS - 1).on)) return null;
    const time = menuTimes.find((one) => one.id === (state.id ?? ids.find((id) => menuTimes.some((known) => known.id === id))))!;
    return { name: time.name, next: state.starts === null ? null : new Date(Date.parse(state.day) + state.starts * 60_000).toISOString().slice(0, 16) };
  };
  return (product: { times?: string[]; categoryIds?: string[] }): OffTime | null => {
    const ids = menuTimes.length ? siteMenuTimes.of(product, menu.categories) : null;
    if (!ids) return null;
    const key = ids.join();
    if (!answers.has(key)) answers.set(key, judge(ids));
    return answers.get(key)!;
  };
}

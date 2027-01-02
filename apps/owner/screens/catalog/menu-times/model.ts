// Owns what an owner's press does to the menu draft's times (add or change a time, tick a section, delete a time, undo)
// and the ready-made times a new one starts from. Pure; the server's own checks are domain/menu-times.ts.
import { USUAL, type MenuTime } from "@/workers/phase1-foundation/src/domain/menu-times";
import { nextOccasion } from "@/workers/phase1-foundation/src/domain/occasion-dates";
import { isSkip } from "@/workers/phase1-foundation/src/domain/special-menu-change";
import { cafeNow } from "@/workers/phase1-foundation/src/domain/special-menu-days";
import type { CatalogCategory, CatalogDraft, CatalogProduct, Localized } from "../catalog-model";

export const newTimeId = (): string => `t-${crypto.randomUUID().replaceAll("-", "").slice(0, 20)}`;

export type Preset = { key: "breakfast" | "lunch" | "dinner" | "iftar" | "suhoor"; name: Localized; hours: [number, number]; dated: boolean };
export const PRESETS: readonly Preset[] = [
  { key: "breakfast", name: { en: "Breakfast", ar: "الفطار" }, hours: [480, 720], dated: false },
  { key: "lunch", name: { en: "Lunch", ar: "الغداء" }, hours: [780, 1020], dated: false },
  { key: "dinner", name: { en: "Dinner", ar: "العشاء" }, hours: [1080, 60], dated: false },
  { key: "iftar", name: { en: "Iftar", ar: "الإفطار" }, hours: [1065, 1200], dated: true },
  { key: "suhoor", name: { en: "Suhoor", ar: "السحور" }, hours: [60, 240], dated: true },
];

/** Today on the café's clock, not the phone's zone. */
export function cafeDate(timeZone: string, at = new Date()): string {
  try { return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(at); }
  catch { return at.toISOString().slice(0, 10); }
}

/** The day whose menus guests have now, which isOver is asked about: today, or after midnight the night still running. */
export const menuDate = (times: readonly MenuTime[], timeZone: string): string =>
  cafeNow(times, { today: cafeDate(timeZone), opens: 0, timeZone }, new Date()).date;

/** The next Ramadan (or the rest of this one) on the Umm al-Qura calendar, to fill in the dates; null where the phone lacks it. */
export const nextRamadan = (today: string) => nextOccasion("ramadan", today);

/** The time added at the end, or put in place of the one with its id. */
export function withTime<D extends CatalogDraft>(draft: D, time: MenuTime): D {
  const list = draft.menuTimes ?? [];
  return { ...draft, menuTimes: list.some((one) => one.id === time.id) ? list.map((one) => one.id === time.id ? time : one) : [...list, time] };
}

/** Ticks or unticks a time for a section; with none left it is served all day (null clears it on the server). */
export function toggleSection<D extends CatalogDraft>(draft: D, categoryId: string, timeId: string): D {
  return { ...draft, categories: draft.categories.map((category) => {
    if (category.id !== categoryId) return category;
    const now = category.times ?? [];
    const next = now.includes(timeId) ? now.filter((id) => id !== timeId) : [...now, timeId];
    return { ...category, times: next.every((id) => id === USUAL) ? null : next };
  }) };
}

/** A time without the stops of times not in `ids`; with none left it has no stops at all (the server refuses an empty list). */
export function withStopsIn(time: MenuTime, ids: ReadonlySet<string>): MenuTime {
  if (!time.stops?.some((id) => !ids.has(id))) return time;
  const { stops, ...rest } = time;
  const left = stops.filter((id) => ids.has(id));
  return left.length ? { ...rest, stops: left } : rest;
}

/** The times with stops of each other alone. One that only left a weekly menu out (isSkip) goes with that menu. */
export function keptTimes(times: readonly MenuTime[]): MenuTime[] {
  const ids = new Set(times.map((time) => time.id));
  return times.map((time) => withStopsIn(time, ids)).filter((time) => !isSkip(time) || time.stops);
}

/** What one item follows: null is the same as its sections, [] all day, ids its own times; USUAL among them, its sections too. */
export function setItemTimes<D extends CatalogDraft>(draft: D, productId: string, times: string[] | null): D {
  return { ...draft, products: draft.products.map((product) => product.id === productId ? { ...product, times } : product) };
}

/** Two answers of what an item follows, told apart; the order of ticks does not count. */
export const sameTimes = (a: readonly string[] | null | undefined, b: readonly string[] | null | undefined): boolean =>
  !a || !b ? !a && !b : a.length === b.length && a.every((id) => b.includes(id));

const onlyThis = (times: string[] | null | undefined, id: string) => Boolean(times?.length && times.every((one) => one === id));

/** The sections and items served at this time and no other: deleting it asks what they become. */
export const onlyAt = (draft: CatalogDraft, id: string): { sections: CatalogCategory[]; items: CatalogProduct[] } =>
  ({ sections: draft.categories.filter((category) => onlyThis(category.times, id)), items: draft.products.filter((product) => onlyThis(product.times, id)) });

/** Deletes a time. `becomes`: the time taken by what was served at it alone, or null for all day. */
export function removeTime<D extends CatalogDraft>(draft: D, id: string, becomes: string | null): D {
  const follow = <R extends { times?: string[] | null }>(record: R, allDay: string[] | null): R => {
    if (!record.times?.includes(id)) return record;
    const left = record.times.filter((one) => one !== id);
    return { ...record, times: !left.length ? becomes ? [becomes] : allDay : left.every((one) => one === USUAL) ? null : left };
  };
  return { ...draft,
    menuTimes: keptTimes((draft.menuTimes ?? []).filter((time) => time.id !== id)),
    // A section with no time has none; an item keeps "all day" of its own ([]), whatever its sections do.
    categories: draft.categories.map((category) => follow(category, null)),
    products: draft.products.map((product) => follow(product, [])) };
}

export type TimesState = { menuTimes: MenuTime[]; sections: Map<string, string[] | undefined>; items: Map<string, string[] | undefined> };

/** The times and what follows them, to go back to with Undo. */
export const timesState = (draft: CatalogDraft): TimesState => ({ menuTimes: draft.menuTimes ?? [],
  sections: new Map(draft.categories.map((category) => [category.id, category.times ?? undefined])),
  items: new Map(draft.products.map((product) => [product.id, product.times ?? undefined])) });

const sameList = (a: string[] | undefined, b: string[] | undefined) => a === b || Boolean(a && b && a.length === b.length && a.every((id, at) => id === b[at]));

/** Puts the times back as they were; everything else in the draft stays as it is now. */
export function restoreTimes<D extends CatalogDraft>(draft: D, state: TimesState): D {
  const back = <R extends { id: string; times?: string[] | null }>(record: R, was: Map<string, string[] | undefined>): R => {
    if (!was.has(record.id)) return record;
    const times = was.get(record.id);
    return sameList(times, record.times ?? undefined) ? record : { ...record, times: times ?? null };
  };
  return { ...draft, menuTimes: state.menuTimes, categories: draft.categories.map((category) => back(category, state.sections)),
    products: draft.products.map((product) => back(product, state.items)) };
}

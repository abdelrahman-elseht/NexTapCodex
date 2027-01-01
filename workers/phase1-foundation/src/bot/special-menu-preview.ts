// Owns what the owner reads before saying yes to a special menu, new, changed (the old then the new) or used again: the menu time the answers
// make, its items, the special menus it replaces or gives way to and on which days, what runs after it, and the menus of its own rank it meets,
// which the owner settles. Pure: the same menu and answers give the same words. Excludes the rule (domain/menu-times.ts), the questions (special-menu.ts) and the write (special-menu-save.ts).
import type { Catalog, CatalogProduct } from "../domain/catalog";
import { hoursMeet, MAX_MENU_TIME_NAME, specialMenuClashes, specialMenusByDay, type MenuTime } from "../domain/menu-times";
import { shiftDay } from "../domain/order-records";
import { changedSpecialMenu, onMenu, staysOn } from "../domain/special-menu-change";
import { cannotJoin, offSometimes } from "../domain/special-menu-edit";
import { itemName } from "./actions";
import type { SpecialDraft } from "./special-menu-draft";
import { chosenItems } from "./special-menu-items";
import { specialText as words } from "./special-menu-texts";

const MAX_NAMES = 10, YEAR = 365;
/** Stands for the menu until it is saved under an id of its own. */
const NEW_ID = "new";
const weekdayOf = (date: string) => new Date(date).getUTCDay();
/** The first week of these dates, which has every week day there is in them. */
const firstWeek = (from: string, to: string) => Array.from({ length: 7 }, (_, at) => shiftDay(from, at)).filter((date) => date <= to);
export const shownName = (time: Pick<MenuTime, "name">): string => time.name.ar || time.name.en || "";
/** Hours from a minute to the same one are the whole business day. */
export const isWholeDay = (time: Pick<MenuTime, "hours">): boolean => time.hours.some(([start, end]) => start === end);

export const draftName = (draft: SpecialDraft): { ar: string; en: string } => {
  if (!draft.name && draft.base) { const { ar, en } = draft.base.name; return { ar: ar ?? en!, en: en ?? ar! }; }
  const usual = words.nameOf(draft.occasion, draft.days);
  return draft.name ? { ar: draft.name, en: draft.name } : { ar: usual.ar.slice(0, MAX_MENU_TIME_NAME), en: usual.en };
};

export interface SpecialPlan {
  time: Omit<MenuTime, "id">;
  on: Set<string>;
  /** Where it goes in the list of times; absent is the end. */
  place?: number;
  /** An equal one nobody has settled yet: nothing is shown for a yes before that. */
  clash?: { name: string; when: string };
  text: string;
  /** The menu there is, which is saved anew under its id; `same`: nothing of it was changed yet. */
  base?: MenuTime;
  same?: boolean;
  again?: boolean;
}

/** `opens`: the minute the café's day starts on, which a whole day runs from and to. `gone`: items that were on it and left the menu. Null when
 *  nothing that was ticked can be on it. */
export function planSpecial(draft: SpecialDraft, catalog: Catalog, { today, opens }: { today: string; opens: number }, gone: readonly string[] = []): SpecialPlan | null {
  const base = catalog.menuTimes?.find((time) => time.id === draft.base?.id), id = base?.id ?? NEW_ID, again = Boolean(draft.base?.again);
  const was = (product: CatalogProduct) => Boolean(base) && onMenu(catalog, product, id);
  const chosen = chosenItems(catalog, draft), stuck = chosen.filter((product) => !was(product) && cannotJoin(catalog, product)), only = draft.mode === "only";
  const items = chosen.filter((product) => !stuck.includes(product) && (only || was(product) || offSometimes(catalog, product)));
  const on = new Set(items.map((item) => item.id)), stays = base ? catalog.products.filter((product) => product.visible && !on.has(product.id) && staysOn(catalog, product, id)) : [];
  if (!items.length) return null;
  const time = { ...timeOf(draft, opens, base), ...(only ? { only: true as const } : {}) }, { days } = time;
  const mine: MenuTime = { ...time, id }, start = draft.from && draft.from > today ? draft.from : today, others = (catalog.menuTimes ?? []).filter((one) => one.id !== id);

  const moved = !base || again || words.when(base) !== words.when(time) || words.hoursOf(base.hours) !== words.hoursOf(time.hours);
  const clashes = moved ? specialMenuClashes([...others, mine], start).filter(({ menus }) => menus.includes(id)) : [];
  const rivals = clashes.map(({ menus }) => menus.find((one) => one !== id)!);
  const place = draft.winner === "old" && rivals.length ? Math.min(...rivals.map((rival) => others.findIndex((one) => one.id === rival))) : base && !draft.winner ? catalog.menuTimes!.indexOf(base) : undefined;
  const { menuTimes } = changedSpecialMenu(catalog, mine, on, place), met = meetings(menuTimes, mine, start);
  const rival = draft.winner ? undefined : met.over.find(({ other }) => rivals.includes(other.id)) ?? (rivals.length ? { other: menuTimes.find((one) => one.id === rivals[0])!, when: words.day(clashes[0]!.date) } : undefined);

  const listed = items.slice(0, MAX_NAMES).map(itemName), usual = chosen.length - stuck.length - items.length, after = draft.to ? shiftDay(draft.to, 1) : null;
  const next = after ? specialMenusByDay(menuTimes, after, after)[0]!.menus[0] : undefined, name = draftName(draft).ar;
  const added = base ? items.filter((product) => !was(product)) : [], removed = base ? catalog.products.filter((product) => product.visible && was(product) && !on.has(product.id) && !stays.includes(product)) : [];
  const few = (products: readonly CatalogProduct[]) => words.some(products.slice(0, MAX_NAMES).map(itemName), products.length - MAX_NAMES);
  const shows = (line: (now: string, old?: string) => string, of: (time: Omit<MenuTime, "id">) => string) => line(of(time), base && !again && of(base) !== of(time) ? of(base) : undefined);
  const text = [!base ? words.confirm(name) : again ? words.again(name) : words.changing(shownName(base), name), shows(words.days, words.when), shows(words.hours, (one) => words.hoursOf(one.hours, opens)),
    words.items(listed, items.length - listed.length), ...(added.length ? [words.adding(few(added))] : []), ...(removed.length ? [words.removing(few(removed))] : []), ...(stays.length ? [words.staysOn(few(stays))] : []),
    ...(again ? hiddenOrGone(catalog, id, gone, few) : []),
    only ? words.onlyThis : words.addedToUsual, ...(usual ? [words.unaffected(usual)] : []), ...(stuck.length ? [words.cannotJoin(stuck.slice(0, MAX_NAMES).map(itemName))] : []),
    ...met.over.map(({ other, when, back }) => words.replaces(shownName(other), when, back)), ...met.under.map(({ other, when }) => words.givesWay(shownName(other), when)),
    ...(only ? [after ? words.after(after, next ? shownName(menuTimes.find((one) => one.id === next)!) : null) : days ? words.otherDays : ""].filter(Boolean) : [])].join("\n");
  return { time, on, ...(place === undefined ? {} : { place }), ...(rival ? { clash: { name: shownName(rival.other), when: rival.when } } : {}), text,
    ...(base ? { base, again, same: !again && !moved && !added.length && !removed.length && shownName(base) === shownName(time) } : {}) };
}

/** The time the answers make: what was not asked of a menu there is stays as it has it. */
function timeOf(draft: SpecialDraft, opens: number, base: MenuTime | undefined): Omit<MenuTime, "id"> {
  const { from, to } = draft, whole = !base || (draft.base?.allDay && !isWholeDay(base));
  // the next Friday alone is a date: its week day adds nothing
  const allDays = from && to && firstWeek(from, to).every((date) => draft.days?.includes(weekdayOf(date))), days = allDays || (base && !base.days && draft.days?.length === 7) ? undefined : draft.days;
  return { name: base && !draft.name ? base.name : draftName(draft), ...(days ? { days } : {}), hours: draft.hours && !draft.base?.moreHours ? [draft.hours] : whole ? [[opens, opens]] : base.hours,
    ...(from ? { from } : {}), ...(to ? { to } : {}), ...(base?.stops && (from || to) ? { stops: base.stops } : {}) };
}

/** What is not on a menu used again as it was the last time. */
function hiddenOrGone(catalog: Catalog, id: string, gone: readonly string[], few: (products: readonly CatalogProduct[]) => string): string[] {
  const hidden = catalog.products.filter((product) => !product.visible && onMenu(catalog, product, id));
  return [...(hidden.length ? [words.hiddenNow(few(hidden))] : []), ...(gone.length ? [words.gone(words.some(gone.slice(0, MAX_NAMES), gone.length - MAX_NAMES))] : [])];
}

type Met = { other: MenuTime; when: string; back: string | null };
/** The special menus that would run on its days without it (`over`), and those that run in its place (`under`), each with its days. */
function meetings(times: readonly MenuTime[], mine: MenuTime, start: string): { over: Met[]; under: Met[] } {
  const byId = new Map(times.map((time) => [time.id, time])), over = new Map<string, string[]>(), under = new Map<string, string[]>();
  const end = mine.to && mine.to < shiftDay(start, YEAR) ? mine.to : shiftDay(start, YEAR);
  for (const { date, menus } of specialMenusByDay(times, start, end)) {
    if (mine.days && !mine.days.includes(weekdayOf(date))) continue;
    const at = mine.only ? menus.indexOf(mine.id) : menus.length;
    if (at < 0) continue;   // another time stops it that day
    const meets = (id: string) => hoursMeet(mine, byId.get(id)!);
    const above = menus.slice(0, at).find(meets), below = above ? undefined : menus.slice(at + 1).find(meets);
    if (above) under.set(above, [...under.get(above) ?? [], date]);
    if (below) over.set(below, [...over.get(below) ?? [], date]);
  }
  const later = mine.to ? specialMenusByDay(times, shiftDay(end, 1), shiftDay(end, YEAR)) : [];
  const described = (met: Map<string, string[]>): Met[] => [...met].map(([id, dates]) => {
    const other = byId.get(id)!, first = dates[0]!, last = dates.at(-1)!;
    // two weekly ones meet every week, not on a count of days
    const weekly = !mine.from && !other.from && !other.to, when = weekly ? words.onDays([...new Set(dates.map((date) => weekdayOf(date)))].sort()) : words.forDays(dates.length, first, last);
    return { other, when, back: later.find(({ menus }) => menus[0] === id)?.date ?? null };
  });
  return { over: described(over), under: described(under) };
}

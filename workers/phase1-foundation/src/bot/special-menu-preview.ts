// Owns what the owner reads before saying yes to a special menu: the menu time the answers make, its items, the special menus it replaces or
// gives way to and on which days, what runs after it, and the menus of its own rank it meets, which the owner settles. Pure: the same menu and
// answers give the same words. Excludes the rule (domain/menu-times.ts), the questions (special-menu.ts) and the write (special-menu-save.ts).
import type { Catalog } from "../domain/catalog";
import { hoursMeet, MAX_MENU_TIME_NAME, specialMenuClashes, specialMenusByDay, type MenuTime } from "../domain/menu-times";
import { shiftDay } from "../domain/order-records";
import { cannotJoin, offSometimes, withSpecialMenu } from "../domain/special-menu-edit";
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
const shownName = (time: Pick<MenuTime, "name">) => time.name.ar || time.name.en || "";

export const draftName = (draft: SpecialDraft): { ar: string; en: string } => {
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
}

/** `opens`: the minute the café's day starts on, which a whole day runs from and to. Null when nothing that was ticked can be on it. */
export function planSpecial(draft: SpecialDraft, catalog: Catalog, { today, opens }: { today: string; opens: number }): SpecialPlan | null {
  const chosen = chosenItems(catalog, draft), stuck = chosen.filter((product) => cannotJoin(catalog, product)), only = draft.mode === "only";
  const items = chosen.filter((product) => !stuck.includes(product) && (only || offSometimes(catalog, product)));
  if (!items.length) return null;
  const names = draftName(draft), on = new Set(items.map((item) => item.id));
  // the next Friday alone is a date: its week day adds nothing
  const days = draft.from && firstWeek(draft.from, draft.to!).every((date) => draft.days?.includes(weekdayOf(date))) ? undefined : draft.days;
  const time: Omit<MenuTime, "id"> = { name: names, ...(days ? { days } : {}), hours: [draft.hours ?? [opens, opens]],
    ...(draft.from ? { from: draft.from } : {}), ...(draft.to ? { to: draft.to } : {}), ...(only ? { only: true } : {}) };
  const mine: MenuTime = { ...time, id: NEW_ID }, start = draft.from && draft.from > today ? draft.from : today;

  const clashes = specialMenuClashes([...catalog.menuTimes ?? [], mine], start).filter(({ menus }) => menus.includes(NEW_ID));
  const rivals = clashes.map(({ menus }) => menus.find((id) => id !== NEW_ID)!);
  const place = draft.winner === "old" && rivals.length ? Math.min(...rivals.map((id) => catalog.menuTimes!.findIndex((time) => time.id === id))) : undefined;
  const { menuTimes } = withSpecialMenu(catalog, mine, on, place), met = meetings(menuTimes, mine, start);
  const rival = draft.winner ? undefined : met.over.find(({ other }) => rivals.includes(other.id)) ?? (rivals.length ? { other: menuTimes.find((time) => time.id === rivals[0])!, when: words.day(clashes[0]!.date) } : undefined);

  const listed = items.slice(0, MAX_NAMES).map(itemName), usual = chosen.length - stuck.length - items.length, after = draft.to ? shiftDay(draft.to, 1) : null;
  const next = after ? specialMenusByDay(menuTimes, after, after)[0]!.menus[0] : undefined;
  const text = [words.confirm(names.ar), draft.from ? words.on(draft.from, draft.to!, days) : words.weekly(draft.days ?? []), words.hours(draft.hours), words.items(listed, items.length - listed.length),
    only ? words.onlyThis : words.addedToUsual, ...(usual ? [words.unaffected(usual)] : []), ...(stuck.length ? [words.cannotJoin(stuck.slice(0, MAX_NAMES).map(itemName))] : []),
    ...met.over.map(({ other, when, back }) => words.replaces(shownName(other), when, back)), ...met.under.map(({ other, when }) => words.givesWay(shownName(other), when)),
    ...(only ? [after ? words.after(after, next ? shownName(menuTimes.find((time) => time.id === next)!) : null) : words.otherDays] : [])].join("\n");
  return { time, on, ...(place === undefined ? {} : { place }), ...(rival ? { clash: { name: shownName(rival.other), when: rival.when } } : {}), text };
}

type Met = { other: MenuTime; when: string; back: string | null };
/** The special menus that would run on its days without it (`over`), and those that run in its place (`under`), each with its days. */
function meetings(times: readonly MenuTime[], mine: MenuTime, start: string): { over: Met[]; under: Met[] } {
  const byId = new Map(times.map((time) => [time.id, time])), over = new Map<string, string[]>(), under = new Map<string, string[]>();
  const end = mine.to && mine.to < shiftDay(start, YEAR) ? mine.to : shiftDay(start, YEAR);
  for (const { date, menus } of specialMenusByDay(times, start, end)) {
    if (mine.days && !mine.days.includes(weekdayOf(date))) continue;
    const at = mine.only ? menus.indexOf(NEW_ID) : menus.length;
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

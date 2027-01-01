// Owns the answers that make a special menu in the New time window, and what they become: the menu time and the menu with its items, through the
// same functions as the bot (workers/.../domain/special-menu-*.ts), so both make the same menu. Pure. Excludes the window (menu-sheet.tsx),
// which menu wins (domain/menu-times.ts) and ending or leaving one out (menus.ts).
import { MAX_MENU_TIMES, type MenuTime } from "@/workers/phase1-foundation/src/domain/menu-times";
import { nextOccasion, nextYearly } from "@/workers/phase1-foundation/src/domain/occasion-dates";
import { changedSpecialMenu, onMenu } from "@/workers/phase1-foundation/src/domain/special-menu-change";
import { isWholeDay } from "@/workers/phase1-foundation/src/domain/special-menu-days";
import { cannotJoin, offSometimes, withSpecialMenu } from "@/workers/phase1-foundation/src/domain/special-menu-edit";
import { CHRISTMAS, daysWithin, nextTime, occasionName, placeUnder, rivalsOf, WEEKEND, type Occasion } from "@/workers/phase1-foundation/src/domain/special-menu-occasions";
import type { CatalogDraft, CatalogProduct, Locale } from "../catalog-model";
import { asMenu, withMenu } from "./menus";

export type MenuStart = Occasion | "weekend";
export const STARTS: readonly MenuStart[] = ["weekend", "days", "ramadan", "last_ten", "fitr", "adha", "christmas", "dates"];

export type MenuForm = {
  occasion: Occasion;
  /** Week days; null: every day of its dates. */
  days: number[] | null;
  /** Every week, without dates. */
  weekly: boolean; from: string; to: string;
  whole: boolean; hours: Array<[number | null, number | null]>;
  only: boolean; en: string; ar: string;
  /** The ids of its items. */
  on: string[];
  /** Which one runs where it meets another of its rank; null: not said. */
  winner: "new" | "old" | null;
};
/** A window closed with something typed and not saved; `id` null is a new menu. */
export type TypedMenu = { id: string | null; menu: MenuForm; start: string };

/** What moves with the moon, so the dates are a proposal. */
export const byTheMoon = (occasion: Occasion): boolean => !["christmas", "days", "dates"].includes(occasion);
export const christmasDates = (today: string): string[] => CHRISTMAS.map(([month, day]) => nextYearly(month, day, today)).sort();

function datesOf(occasion: Occasion, today: string): { from: string; to: string } {
  const found = occasion === "christmas" ? { from: christmasDates(today)[0]!, to: christmasDates(today)[0]! }
    : occasion === "days" || occasion === "dates" ? null : nextOccasion(occasion, today);
  return found ?? { from: "", to: "" };
}

export function newMenu(start: MenuStart, today: string): MenuForm {
  const occasion = start === "weekend" ? "days" : start, days = start === "weekend" ? [...WEEKEND] : occasion === "days" ? [] : null;
  return { occasion, days, weekly: occasion === "days", ...datesOf(occasion, today), whole: true, hours: [[null, null]], only: true, ...occasionName(occasion, days ?? []), on: [], winner: null };
}

/** The answers as the saved menu has them. */
export function menuForm(draft: CatalogDraft, time: MenuTime): MenuForm {
  const catalog = asMenu(draft), whole = isWholeDay(time), weekly = !time.from && !time.to;
  return { occasion: weekly ? "days" : "dates", days: time.days ?? (weekly ? [0, 1, 2, 3, 4, 5, 6] : null), weekly, from: time.from ?? "", to: time.to ?? "", whole, hours: whole ? [[null, null]] : time.hours,
    only: Boolean(time.only), en: time.name.en ?? "", ar: time.name.ar ?? "", on: catalog.products.filter((product) => product.visible && onMenu(catalog, product, time.id)).map((product) => product.id), winner: null };
}

/** One that ended, for another time: its items, hours and days, and the next dates of its occasion, known by its name. */
export function menuAgain(draft: CatalogDraft, time: MenuTime, today: string): MenuForm {
  const form = menuForm(draft, time);
  if (time.days && !time.from) return { ...form, occasion: "days", weekly: true, from: "", to: "" };
  const occasion = (["ramadan", "last_ten", "fitr", "adha", "christmas"] as const).find((one) => { const name = occasionName(one); return name.ar === time.name.ar || name.en === time.name.en; }) ?? "dates";
  return { ...form, occasion, weekly: false, ...datesOf(occasion, today) };
}

/** Other week days: the name follows them until the owner types one, and so do the dates of a next time only. */
export function withDays(form: MenuForm, days: number[], today: string): MenuForm {
  const was = occasionName("days", form.days ?? []), now = occasionName("days", days), named = form.en !== was.en || form.ar !== was.ar;
  return withWeekly({ ...form, days, ...(named ? {} : now) }, form.weekly, today);
}
export const withWeekly = (form: MenuForm, weekly: boolean, today: string): MenuForm => ({ ...form, weekly, winner: null,
  ...(form.occasion !== "days" ? {} : weekly || !form.days?.length ? { from: "", to: "" } : nextTime(form.days, today)) });

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
/** The time the answers make; what was not changed of a menu there is (`base`) stays exactly as it has it. `opens`: the minute a whole day starts on. */
export function timeOfMenu(form: MenuForm, opens: number, draft: CatalogDraft, base: MenuTime | null): Omit<MenuTime, "id"> {
  const was = base && menuForm(draft, base), name = { ...(form.en.trim() ? { en: form.en.trim() } : {}), ...(form.ar.trim() ? { ar: form.ar.trim() } : {}) };
  const kept = (...keys: Array<keyof MenuForm>) => Boolean(was && keys.every((key) => same(was[key], form[key])));
  const { from, to } = form, days = form.days ? form.weekly ? form.days : daysWithin(form.days, from, to) : undefined;
  const when = kept("days", "weekly", "from", "to") ? { ...(base!.days ? { days: base!.days } : {}), ...(base!.from ? { from: base!.from } : {}), ...(base!.to ? { to: base!.to } : {}) }
    : { ...(days && !(base && !base.days && days.length === 7) ? { days } : {}), ...(from && !form.weekly ? { from } : {}), ...(to && !form.weekly ? { to } : {}) };
  return { name: kept("en", "ar") ? base!.name : name, hours: kept("whole", "hours") ? base!.hours : form.whole ? [[opens, opens]] : form.hours as MenuTime["hours"], ...when,
    ...(base?.stops && ("from" in when || "to" in when) ? { stops: base.stops } : {}), ...(form.only ? { only: true as const } : {}) };
}

export type ItemChoice = { products: CatalogProduct[]; /** Served all day by their own choice inside a section with times: they cannot be on it. */ stuck: Set<string> };
/** The items that can be on it: guests see them, and, for one added to the usual menu, the usual one leaves them out at times. */
export function menuItems(draft: CatalogDraft, only: boolean, id: string | null): ItemChoice {
  const catalog = asMenu(draft), was = (product: (typeof catalog.products)[number]) => id !== null && onMenu(catalog, product, id);
  const shown = new Set(catalog.products.filter((product) => product.visible && (only || was(product) || offSometimes(catalog, product))).map((product) => product.id));
  return { products: draft.products.filter((product) => shown.has(product.id)), stuck: new Set(catalog.products.filter((product) => !was(product) && cannotJoin(catalog, product)).map((product) => product.id)) };
}

/** The first special menu of its rank on the same days, when the answers were changed so that they meet. */
export function rivalOf(draft: CatalogDraft, time: MenuTime, today: string): MenuTime | null {
  const all = draft.menuTimes ?? [], base = all.find((one) => one.id === time.id);
  if (base && same([base.days, base.from, base.to, base.hours, base.only], [time.days, time.from, time.to, time.hours, time.only])) return null;
  const [rival] = rivalsOf(all.filter((one) => one.id !== time.id), time, time.from && time.from > today ? time.from : today);
  return all.find((one) => one.id === rival?.id) ?? null;
}

/** The menu with this one saved, new or in place of the one of its id, and with these items on it. */
export function savedMenu<D extends CatalogDraft>(draft: D, time: MenuTime, form: Pick<MenuForm, "on" | "winner">, today: string): D {
  const catalog = asMenu(draft), all = catalog.menuTimes ?? [], others = all.filter((one) => one.id !== time.id), base = all.find((one) => one.id === time.id);
  const choice = menuItems(draft, Boolean(time.only), base ? time.id : null), on = new Set(choice.products.filter((product) => form.on.includes(product.id) && !choice.stuck.has(product.id)).map((product) => product.id));
  const rivals = form.winner === "old" ? rivalsOf(others, time, time.from && time.from > today ? time.from : today) : [];
  const place = rivals.length ? placeUnder(others, rivals) : base && !form.winner ? all.indexOf(base) : undefined;
  return withMenu(draft, base ? changedSpecialMenu(catalog, time, on, place) : withSpecialMenu(catalog, time, on, place));
}

export type MenuProblem = { box: "name" | "hours" | "dates" | "days" };
/** What stops the first step, or null. */
export function menuProblem(form: MenuForm, pageLanguage: Locale | undefined, today: string): MenuProblem | null {
  if (form.occasion === "days" && !form.days?.length) return { box: "days" };
  if (!form.weekly && ((!form.from && !form.to) || (form.from && form.to && form.from > form.to) || (form.to && form.to < today))) return { box: "dates" };
  if (!form.whole && form.hours.some(([from, to]) => from === null || to === null || from === to)) return { box: "hours" };
  return (pageLanguage ? form[pageLanguage] : form.en || form.ar).trim() ? null : { box: "name" };
}
export const menusFull = (draft: CatalogDraft): boolean => (draft.menuTimes?.length ?? 0) >= MAX_MENU_TIMES;

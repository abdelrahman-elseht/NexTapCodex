// Owns what changes a special menu there is, in what saveCatalog takes: other days, hours, name or items, ending it, leaving out one of its
// times, and putting all of it back exactly (the bot's Undo). An item that is on it and nowhere else stays on it, ended or not: without a time
// it would be served all day. Pure. Excludes making one (special-menu-edit.ts), the rule (menu-times.ts) and the questions (bot/special-menu*.ts).
import type { Catalog, CatalogProduct } from "./catalog";
import { catalogInput } from "./catalog-item-edit";
import { siteMenuTimes, USUAL, type MenuTime } from "./menu-times";
import { isMarked, marksOf, withSpecialMenu, type EditedMenu } from "./special-menu-edit";

/** A time nobody follows, which stops a weekly menu on the dates it is left out. */
const SKIP = "skip-";
export const isSkip = (time: Pick<MenuTime, "id">): boolean => time.id.startsWith(SKIP);

/** Whether the item is on the menu, by its own list or its section's. */
export const onMenu = (catalog: Catalog, product: CatalogProduct, id: string): boolean => Boolean(siteMenuTimes.of(product, catalog.categories, catalog.menuTimes ?? [])?.includes(id));
const without = (product: CatalogProduct, id: string) => (product.times ?? []).filter((one) => one !== id);
/** On this menu alone, or through its section: it cannot be taken off here. */
export const staysOn = (catalog: Catalog, product: CatalogProduct, id: string): boolean => onMenu(catalog, product, id)
  && (!product.times?.includes(id) || !without(product, id).length || catalog.categories.some((category) => product.categoryIds.includes(category.id) && category.times?.includes(id)));

/** The menu with this time in place of the one of its id, at `place` among the others (the end when absent), and with exactly these items on it;
 *  hidden ones, and those that cannot be taken off, stay. */
export function changedSpecialMenu(catalog: Catalog, time: MenuTime, on: ReadonlySet<string>, place?: number): EditedMenu {
  const added = new Set(catalog.products.filter((product) => on.has(product.id) && !onMenu(catalog, product, time.id)).map((product) => product.id));
  const off = new Map(catalog.products.filter((product) => product.visible && !on.has(product.id) && onMenu(catalog, product, time.id) && !staysOn(catalog, product, time.id))
    .map((product) => [product.id, without(product, time.id)]));
  const edited = withSpecialMenu({ ...catalog, menuTimes: (catalog.menuTimes ?? []).filter((one) => one.id !== time.id) }, time, added, place);
  return { ...edited, products: edited.products.map((product) => { const left = off.get(product.id); return left ? { ...product, times: left.every((one) => one === USUAL) ? null : left } : product; }) };
}

/** The menu with this one over after `last`; it keeps its items, hours and days for another time. */
export function endedSpecialMenu(catalog: Catalog, id: string, last: string): EditedMenu {
  return { ...catalogInput(catalog), menuTimes: (catalog.menuTimes ?? []).map((time) => time.id === id ? { ...time, ...(time.from && time.from > last ? { from: last } : {}), to: last } : time) };
}

/** The menu with a weekly one left out on these dates. The ones left out before and over by `today` go, so they never fill the list. */
export function skippedSpecialMenu(catalog: Catalog, id: string, dates: { from: string; to: string }, name: MenuTime["name"], today: string): EditedMenu {
  const kept = (catalog.menuTimes ?? []).filter((time) => !isSkip(time) || time.to! >= today);
  return { ...catalogInput(catalog), menuTimes: [...kept, { id: `${SKIP}${crypto.randomUUID().slice(0, 18)}`, name, hours: [[0, 0]], ...dates, stops: [id] }] };
}

/** What a change did not leave in the menu: the order of the times, those that were other or are gone, and the items that followed something else,
 *  together where they followed the same. */
export interface MenusBefore { order: string[]; times: MenuTime[]; follows: Array<[times: string[] | null, marks: string]> }
export function menusBefore(before: Catalog, after: Catalog): MenusBefore {
  const now = new Map((after.menuTimes ?? []).map((time) => [time.id, JSON.stringify(time)])), times = before.menuTimes ?? [];
  const list = (product: CatalogProduct) => JSON.stringify(product.times ?? null);
  const changed = before.products.filter((product, at) => list(product) !== list(after.products[at]!)), ids = new Set(changed.map((product) => product.id));
  return { order: times.map((time) => time.id), times: times.filter((time) => now.get(time.id) !== JSON.stringify(time)),
    follows: [...new Set(changed.map(list))].map((one) => [JSON.parse(one) as string[] | null, marksOf(before, (product) => ids.has(product.id) && list(product) === one)]) };
}
/** The menu as it was; `catalog` has the same times and items as right after the change (menuTimesPrint). */
export function restoredMenus(catalog: Catalog, { order, times, follows }: MenusBefore): EditedMenu {
  const input = catalogInput(catalog), known = new Map([...catalog.menuTimes ?? [], ...times].map((time) => [time.id, time]));
  return { ...input, menuTimes: order.map((id) => known.get(id)!), products: input.products.map((product, at) => { const was = follows.find(([, marks]) => isMarked(marks, at)); return was ? { ...product, times: was[0] } : product; }) };
}

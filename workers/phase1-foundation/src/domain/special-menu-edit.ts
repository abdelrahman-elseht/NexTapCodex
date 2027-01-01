// Owns putting a special menu (a menu time, menu-times.ts) and what is on it into a menu, and taking it out again exactly as it was, all in
// what saveCatalog takes. An item keeps the times it follows; a usual one gets USUAL beside the new id, so its other days stay as they are.
// Pure apart from the print's hash. Excludes changing one there is (special-menu-change.ts), the rule and its checks (menu-times.ts), the save
// (catalog.ts) and the questions (bot/special-menu.ts).
import type { Catalog, CatalogInput, CatalogProduct } from "./catalog";
import { catalogInput } from "./catalog-item-edit";
import { siteMenuTimes, USUAL, type MenuTime } from "./menu-times";

export type EditedMenu = Pick<CatalogInput, "categories" | "products"> & { menuTimes: MenuTime[] };

/** Whether the usual menu leaves it out at some hours: then a time added to it makes it served then. */
export const offSometimes = (catalog: Catalog, product: CatalogProduct): boolean => {
  const ids = siteMenuTimes.of(product, catalog.categories, catalog.menuTimes ?? []);
  return Boolean(ids && !ids.includes(USUAL));
};

/** All day by its own choice inside a section with times: USUAL would give it the section's times, so it cannot join a special menu. */
export const cannotJoin = (catalog: Catalog, product: CatalogProduct): boolean => product.times?.length === 0
  && catalog.categories.some((category) => product.categoryIds.includes(category.id) && category.times?.length);

/** The menu with the time in it, at `place` in the list (the end when absent: of two of one rank the later one wins), and the items on it. */
export function withSpecialMenu(catalog: Catalog, time: MenuTime, on: ReadonlySet<string>, place?: number): EditedMenu {
  const input = catalogInput(catalog), menuTimes = [...catalog.menuTimes ?? []];
  menuTimes.splice(place ?? menuTimes.length, 0, time);
  return { ...input, menuTimes, products: input.products.map((product) => on.has(product.id)
    ? { ...product, times: [...(product.times?.length ? product.times : [USUAL]), time.id] } : product) };
}

/** Some of the menu's items by their place in it, one bit each, as hex without the zeros at the end. */
export function marksOf(catalog: Catalog, marked: (product: CatalogProduct, at: number) => boolean): string {
  const bits = catalog.products.map((product, at) => marked(product, at) ? "1" : "0").join("").replace(/0+$/, "");
  return (bits.match(/.{1,4}/g) ?? []).map((four) => Number.parseInt(four.padEnd(4, "0"), 2).toString(16)).join("");
}
export const isMarked = (marks: string, at: number): boolean => Boolean(Number.parseInt(marks[at >> 2] ?? "0", 16) & (8 >> (at & 3)));

/** What `withoutSpecialMenu` cannot tell from the menu itself: which of its items were all day by their own choice. */
export const allDayMarks = (catalog: Catalog, on: ReadonlySet<string>): string => marksOf(catalog, (product) => on.has(product.id) && product.times?.length === 0);

/** The menu as it was before the time was put in it. */
export function withoutSpecialMenu(catalog: Catalog, id: string, allDay: string): EditedMenu {
  const input = catalogInput(catalog);
  return { ...input, menuTimes: (catalog.menuTimes ?? []).filter((time) => time.id !== id), products: input.products.map((product, at) => {
    if (!product.times?.includes(id)) return product;
    const left = product.times.filter((one) => one !== id);
    return { ...product, times: isMarked(allDay, at) ? [] : left.every((one) => one === USUAL) ? null : left };
  }) };
}

/** A print of the menu's times and of what every section and item follows: the same print, the same special menus. */
export async function menuTimesPrint(catalog: Catalog): Promise<string> {
  const follows = (records: ReadonlyArray<{ id: string; times?: string[] | null }>) => records.map((record) => [record.id, record.times ?? null]);
  const text = JSON.stringify([catalog.menuTimes ?? [], follows(catalog.categories), follows(catalog.products)]);
  return [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)))].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

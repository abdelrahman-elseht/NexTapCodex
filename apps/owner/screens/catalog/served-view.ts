// Owns what an item's "Served" box says on the Products list, and what it follows: its own times, or its categories'
// by the guest page's own rule (domain/menu-times.ts siteMenuTimes). No clock: it says what the item follows, not whether
// it is on now. The window behind it is menu-times/served-sheet.tsx.
import { siteMenuTimes, USUAL, type MenuTime } from "@/workers/phase1-foundation/src/domain/menu-times";
import type { CatalogCategory, CatalogProduct, Locale } from "./catalog-model";
import { andWords, say, timeName } from "./menu-times/words";

/** `more`: a second line under the value. */
export type ServedCell = { label: string; value: string; more?: string };

export const categoryName = (category: CatalogCategory, locale: Locale): string => category.title[locale] || category.title.en || category.title.ar || category.id;

/** The categories an item is in, in its own order (the one it was put in first is first). */
export const categoriesOf = (product: CatalogProduct, categories: readonly CatalogCategory[]): CatalogCategory[] =>
  (product.categoryIds ?? []).flatMap((id) => categories.filter((category) => category.id === id));

/** "Lunch and Dinner", in the order of the menu's times; "All day" for none. With USUAL: "As usual, and on Friday menu". */
export function followedWords(ids: readonly string[] | null, times: readonly MenuTime[], locale: Locale): string {
  const names = times.filter((time) => ids?.includes(time.id)).map((time) => timeName(time, locale));
  if (ids?.includes(USUAL) && names.length) return `${say(locale, "As usual, and on ", "كالمعتاد، وأيضًا في ")}${andWords(names, locale)}`;
  return names.length ? andWords(names, locale) : say(locale, "All day", "طوال اليوم");
}
/** The times an item is on beside its usual ones. */
const besides = (ids: readonly string[], times: readonly MenuTime[], locale: Locale): string =>
  say(locale, "Also on ", "وأيضًا في ") + andWords(times.filter((time) => ids.includes(time.id)).map((time) => timeName(time, locale)), locale);

/** What an item would follow with no times of its own. */
export const fromCategories = (product: CatalogProduct, categories: readonly CatalogCategory[], times: readonly MenuTime[]): string[] | null =>
  // the rule reads a null list (a section just cleared) as none
  siteMenuTimes.of({ categoryIds: product.categoryIds ?? [] }, categories as ReadonlyArray<{ id: string; times?: string[] }>, times);

export function servedCell(product: CatalogProduct, categories: readonly CatalogCategory[], times: readonly MenuTime[], locale: Locale): ServedCell {
  const label = say(locale, "Served", "يُقدَّم");
  // With no times made, everything is served all day, whatever was stored.
  if (!times.length) return { label, value: followedWords(null, times, locale) };
  if (product.times?.some((id) => id !== USUAL) && product.times.includes(USUAL)) {
    const usual = servedCell({ ...product, times: null }, categories, times, locale);
    return { ...usual, more: [usual.more, besides(product.times, times, locale)].filter(Boolean).join(say(locale, ". ", "، ")) };
  }
  if (product.times) return { label: say(locale, "Own time", "وقت خاص"), value: followedWords(product.times, times, locale) };
  const mine = categoriesOf(product, categories);
  if (mine.length > 1) return { label, value: say(locale, "Same as its sections", "مثل أقسامه"), more: andWords(mine.map((category) => categoryName(category, locale)), locale) };
  return { label, value: followedWords(fromCategories(product, categories, times), times, locale) };
}

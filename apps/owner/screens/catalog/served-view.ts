// Owns what an item's "Served" box says on the Products list, and what it follows: its own times, or its categories'
// by the guest page's own rule (domain/menu-times.ts siteMenuTimes). It says what the item follows, not whether it is on now;
// of the clock it knows only the café's day (menu-times/model.ts menuDate), to leave out times that ended. The window behind it is menu-times/served-sheet.tsx.
import { siteMenuTimes, USUAL, type MenuTime } from "@/workers/phase1-foundation/src/domain/menu-times";
import { isOver } from "@/workers/phase1-foundation/src/domain/special-menu-days";
import type { CatalogCategory, CatalogProduct, Locale } from "./catalog-model";
import { andWords, say, timeName } from "./menu-times/words";

/** `more`: a second line under the value. */
export type ServedCell = { label: string; value: string; more?: string };

export const categoryName = (category: CatalogCategory, locale: Locale): string => category.title[locale] || category.title.en || category.title.ar || category.id;

/** The categories an item is in, in its own order (the one it was put in first is first). */
export const categoriesOf = (product: CatalogProduct, categories: readonly CatalogCategory[]): CatalogCategory[] =>
  (product.categoryIds ?? []).flatMap((id) => categories.filter((category) => category.id === id));

const live = (times: readonly MenuTime[], date: string): MenuTime[] => times.filter((time) => !isOver(time, date));
/** The ended times an item is on when it is on nothing else: guests cannot order it, as on the published page. Empty when it is served. */
const endedOnly = (ids: readonly string[] | null, times: readonly MenuTime[], date: string): MenuTime[] => {
  const on = ids?.includes(USUAL) ? [] : times.filter((time) => ids?.includes(time.id));
  return live(on, date).length ? [] : on;
};

/** "Lunch and Dinner", in the order of the menu's times; "All day" for none. With USUAL: "As usual, and on Friday menu". Ended
 *  ones are left out; with those alone, "Not served now". */
export function followedWords(ids: readonly string[] | null, times: readonly MenuTime[], locale: Locale, date: string): string {
  if (endedOnly(ids, times, date).length) return say(locale, "Not served now", "لا يُقدَّم الآن");
  const names = live(times, date).filter((time) => ids?.includes(time.id)).map((time) => timeName(time, locale));
  if (ids?.includes(USUAL) && names.length) return `${say(locale, "As usual, and on ", "كالمعتاد، وأيضًا في ")}${andWords(names, locale)}`;
  return names.length ? andWords(names, locale) : say(locale, "All day", "طوال اليوم");
}
/** What an item would follow with no times of its own. */
export const fromCategories = (product: CatalogProduct, categories: readonly CatalogCategory[], times: readonly MenuTime[]): string[] | null =>
  // the rule reads a null list (a section just cleared) as none
  siteMenuTimes.of({ categoryIds: product.categoryIds ?? [] }, categories as ReadonlyArray<{ id: string; times?: string[] }>, times);

export function servedCell(product: CatalogProduct, categories: readonly CatalogCategory[], times: readonly MenuTime[], locale: Locale, date: string): ServedCell {
  const label = say(locale, "Served", "يُقدَّم");
  const words = (ids: readonly string[] | null) => followedWords(ids, times, locale, date);
  const names = (list: readonly MenuTime[]) => andWords(list.map((time) => timeName(time, locale)), locale);
  // With no times made, everything is served all day, whatever was stored.
  if (!times.length) return { label, value: words(null) };
  const ids = product.times ?? fromCategories(product, categories, times);
  if (product.times?.includes(USUAL)) {
    const also = live(times, date).filter((time) => product.times!.includes(time.id));
    const usual = servedCell({ ...product, times: null }, categories, times, locale, date);
    if (!also.length) return usual;
    // Its sections' times ended: the ones beside them are all it has.
    if (endedOnly(fromCategories(product, categories, times), times, date).length) return { label, value: names(also) };
    return { ...usual, more: [usual.more, `${say(locale, "Also on ", "وأيضًا في ")}${names(also)}`].filter(Boolean).join(say(locale, ". ", "، ")) };
  }
  const ended = endedOnly(ids, times, date);
  if (ended.length) return { label, value: words(ids), more: say(locale, `${names(ended)} ended`, `انتهى: ${names(ended)}`) };
  if (product.times) return { label: say(locale, "Own time", "وقت خاص"), value: words(ids) };
  const mine = categoriesOf(product, categories);
  if (mine.length > 1) return { label, value: say(locale, "Same as its sections", "مثل أقسامه"), more: andWords(mine.map((category) => categoryName(category, locale)), locale) };
  return { label, value: words(ids) };
}

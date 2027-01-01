// Owns the step where the owner ticks what is on a special menu: the menu section by section and in pages, the buttons of one page, what a
// tick changes, and item names typed instead. Pure; the ticks live in the chat's state alone (special-menu-draft.ts). Excludes the other steps.
import type { Catalog, CatalogProduct } from "../domain/catalog";
import { offSometimes } from "../domain/special-menu-edit";
import { itemName } from "./actions";
import type { Choice } from "./chat";
import { exactMatches } from "./item-search";
import { picked, shortPrint, withPicks, type SpecialDraft } from "./special-menu-draft";
import { specialText as words } from "./special-menu-texts";
import { botText } from "./texts";

const PAGE = 10;
const ON = "✅ ", OFF = "▫️ ";
export interface MenuSection { title: string; items: CatalogProduct[] }

/** The sections with something to tick: items guests see, and for a menu added to the usual one only those the usual one leaves out at times. */
export function sectionsOf(catalog: Catalog, mode: SpecialDraft["mode"]): MenuSection[] {
  const items = catalog.products.filter((product) => product.visible && (mode !== "added" || offSometimes(catalog, product)));
  const known = new Set(catalog.categories.map((category) => category.id));
  return [...catalog.categories.map((category) => ({ title: itemName(category), items: items.filter((product) => product.categoryIds.includes(category.id)) })),
    { title: words.otherItems, items: items.filter((product) => !product.categoryIds.some((id) => known.has(id))) }].filter((section) => section.items.length);
}

/** The ticked items as they are in the menu now, in its order. */
export function chosenItems(catalog: Catalog, draft: SpecialDraft): CatalogProduct[] {
  const picks = picked(draft);
  return catalog.products.filter((product) => product.visible && picks.has(shortPrint(product.id)));
}

const place = (draft: SpecialDraft, sections: readonly MenuSection[]) => {
  const at = Math.min(draft.section ?? 0, sections.length - 1), items = sections[at]!.items, pages = Math.ceil(items.length / PAGE), page = (draft.page ?? 0) % pages;
  return { at, items, pages, page, shown: items.slice(page * PAGE, (page + 1) * PAGE) };
};

export function itemsView(draft: SpecialDraft, catalog: Catalog, name: string): { text: string; rows: Choice[][] } {
  const sections = sectionsOf(catalog, draft.mode), picks = picked(draft), { at, pages, page, shown } = place(draft, sections), { buttons } = words;
  const ticks = shown.map((item) => { const print = shortPrint(item.id); return { label: `${picks.has(print) ? ON : OFF}${itemName(item)}`, value: `tick:${print}` }; });
  const rows = Array.from({ length: Math.ceil(ticks.length / 2) }, (_, row) => ticks.slice(row * 2, row * 2 + 2));
  return { text: words.section(at + 1, sections.length, sections[at]!.title, name, sections.flatMap((section) => section.items).filter((item, index, all) => all.indexOf(item) === index && picks.has(shortPrint(item.id))).length),
    rows: [...rows, ...(pages > 1 ? [[{ label: buttons.more(page + 1, pages), value: "page" }]] : []), [{ label: buttons.all, value: "all" }, { label: buttons.none, value: "none" }],
      at + 1 < sections.length ? [{ label: buttons.next, value: "next" }, { label: buttons.finish, value: "finish" }] : [{ label: buttons.last, value: "finish" }],
      [{ label: buttons.back, value: "back" }, { label: botText.buttons.no, value: "no" }]] };
}

/** What a button of the page changes; null for one that leaves the step: the end, or Back from the first section. */
export function pressItems(draft: SpecialDraft, catalog: Catalog, choice: string): SpecialDraft | null {
  const sections = sectionsOf(catalog, draft.mode), { at, items, page } = place(draft, sections), picks = picked(draft);
  if (choice === "page") return { ...draft, page: page + 1 };
  if (choice === "next" && at + 1 < sections.length) return { ...draft, section: at + 1, page: 0 };
  if (choice === "back" && at > 0) return { ...draft, section: at - 1, page: 0 };
  if (choice === "all" || choice === "none") for (const item of items) picks[choice === "all" ? "add" : "delete"](shortPrint(item.id));
  else if (choice.startsWith("tick:")) { const print = choice.slice(5); if (!picks.delete(print)) picks.add(print); }
  else return null;
  return withPicks(draft, picks);
}

/** Item names typed as the menu has them, joined by commas or "and"; they are ticked, never unticked. */
export function typeItems(draft: SpecialDraft, catalog: Catalog, text: string): { draft: SpecialDraft; names: string[] } | null {
  const items = [...new Set(sectionsOf(catalog, draft.mode).flatMap((section) => section.items))];
  const search = items.map(({ id, title, priceMinor }) => ({ id, title, priceMinor }));
  const found = new Set([text, text.replace(/(?<![\p{L}\p{M}])و(?=\p{L}{3})/gu, " ")].flatMap((said) => exactMatches(said, search)).map((item) => item.id));
  if (!found.size) return null;
  const named = items.filter((item) => found.has(item.id));
  return { draft: withPicks(draft, new Set([...picked(draft), ...named.map((item) => shortPrint(item.id))])), names: named.map(itemName) };
}

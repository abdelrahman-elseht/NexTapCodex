// Owns the rules of the new setup's menu (screens "sections" and "flavours"): turning a reading of the menu photos into
// sections and items, adding items typed or pasted by hand, and moving, merging and deleting sections. Pure: no screen,
// no network. The saving is use-menu.ts, the flavour joining menu-flavours.ts and the fixed lists menu-lists.ts.
import type { CatalogCategory, CatalogDraft, CatalogProduct, Localized } from "@/apps/owner/screens/catalog/catalog-model";
import type { KeptAddOn } from "@/apps/owner/screens/onboarding/menu-parts";
import { previewRead, type MenuRead } from "@/apps/owner/screens/live-editor/editors/catalog-import";
import { readHundredths } from "@/apps/owner/number-text";
import { CATALOG_PRODUCT_LIMIT } from "@/workers/phase1-foundation/src/domain/catalog-limits";
import { knownOtherLanguage } from "@/workers/phase1-foundation/src/onboarding/menu-dictionary";
import { foldWords, sectionParts } from "@/workers/phase1-foundation/src/onboarding/section-names";
import { READY_SECTIONS } from "./menu-ready-sections";
import { choiceKeys, laterChoices, mergeRepeats } from "./menu-repeats";

export type Lang = "en" | "ar";
/** The parts of an item the reader doubted, kept for the prices screen. */
export type Doubt = "price" | "name";

const fold = (value: string | undefined) => foldWords(value ?? "").join(" ");
/** The other name of a section or item the ready lists hold ("Bakery", "Cortado"), where the common names list has none. */
const readyName = (kind: "item" | "section", name: string, from: Lang) =>
  (kind === "section" ? READY_SECTIONS.map((ready) => ready.title) : READY_SECTIONS.flatMap((ready) => ready.items))
    .find((entry) => fold(entry[from]) === fold(name))?.[other(from)];
/** A name in the viewer's language, else in the other one. */
export const say = (text: { en?: string | undefined; ar?: string | undefined } | undefined, locale: Lang) => text?.[locale] || text?.en || text?.ar || "";
export const other = (locale: Lang): Lang => (locale === "en" ? "ar" : "en");

/** Both names as they are saved: the page's language always has one (the catalog requires it). */
export function named(en: string, ar: string, language: Lang): Localized {
  const own = { en: en.trim(), ar: ar.trim() };
  own[language] ||= own[other(language)];
  return own;
}

/** One typed or printed name in its languages: split by script, the other language from the common names list when it holds it. */
export function namesOf(text: string, kind: "item" | "section", language: Lang): Localized {
  const parts = sectionParts(text);
  const clean = text.replace(/\s+/g, " ").trim();
  let en = parts.en, ar = parts.ar;
  if (!en && !ar) { if (language === "ar") ar = clean; else en = clean; }
  if (en && !ar) ar = knownOtherLanguage(kind, en, "en") ?? readyName(kind, en, "en") ?? "";
  if (ar && !en) en = knownOtherLanguage(kind, ar, "ar") ?? readyName(kind, ar, "ar") ?? "";
  return named(en, ar, language);
}

export const sectionOf = (product: CatalogProduct) => product.categoryIds?.[0] ?? "";
/** The item moved to `to` from `from` (the section it was put in first, unless said): its other sections stay. */
export const movedTo = (product: CatalogProduct, to: string, from = sectionOf(product)): string[] => {
  const ids = product.categoryIds ?? [];
  return [...new Set(ids.includes(from) ? ids.map((id) => (id === from ? to : id)) : [to, ...ids])];
};
export const itemsIn = (products: readonly CatalogProduct[], sectionId: string) => products.filter((product) => product.categoryIds?.includes(sectionId));

/** The section with this name in either language, or none. */
export function findSection(categories: readonly CatalogCategory[], title: Partial<Localized>): CatalogCategory | undefined {
  const wanted = [fold(title.en), fold(title.ar)];
  return categories.find((category) => (wanted[0] && fold(category.title.en) === wanted[0]) || (wanted[1] && fold(category.title.ar) === wanted[1]));
}

export const newSection = (title: Localized): CatalogCategory => ({ id: `setup-${crypto.randomUUID()}`, title });

/** An item with no choices yet; `priceMinor` stays empty until the owner types it: a price is never guessed. */
export function newItem(title: Localized, sectionId: string, priceMinor: number | null, taken: readonly CatalogProduct[]): CatalogProduct {
  const codes = new Set(taken.map((product) => product.productCode));
  let number = taken.length + 1;
  while (codes.has(`ITEM-${number}`)) number += 1;
  return {
    id: crypto.randomUUID(), productCode: `ITEM-${number}`, title, options: [], priceMinor, visible: true, priceVisible: true,
    status: "available", categoryIds: sectionId ? [sectionId] : [],
  };
}

const DEFAULT_SECTION = "القائمة Menu";

export type Taken = {
  draft: CatalogDraft;
  /** The items added, in menu order. */
  added: CatalogProduct[];
  /** What each added item's reading was unsure of. */
  unsure: Record<string, Doubt[]>;
  /** A key for each row and printed choice looked at, so the same page read again adds nothing twice. */
  keys: string[];
  /** Choices a later page prints for a dish already there: for the "choices" screen. */
  more: KeptAddOn[];
  /** Items left out because the menu is full. */
  over: number;
};

/** What is doubted about each item, with what another reading doubted added. */
export const addDoubts = (held: Record<string, Doubt[]>, more: Record<string, Doubt[]>): Record<string, Doubt[]> =>
  Object.entries(more).reduce((all, [id, doubts]) => ({ ...all, [id]: [...new Set([...(all[id] ?? []), ...doubts])] }), held);

/**
 * A reading of the menu photos added to the menu that is there. A dish printed twice is one item (menu-repeats.ts). Rows
 * already taken (`before`) and items the menu already holds by name (typed while the photos were read) are left as they are. A row with no heading goes to a "Menu" section;
 * a price the reader could not read stays empty and is marked.
 */
export function takeReading(draft: CatalogDraft & { itemLimit?: number }, read: MenuRead, language: Lang, before: ReadonlySet<string>): Taken {
  const keys: string[] = [];
  const more: KeptAddOn[] = [];
  const have = new Set(draft.products.flatMap((product) => [fold(product.title.en), fold(product.title.ar)]).filter(Boolean));
  const unpriced: boolean[] = [];
  const unsure: Record<string, Doubt[]> = {};
  const keyOf = (row: MenuRead["rows"][number]) => {
    const written = new Set(row.aiWritten ?? []);
    const printed = (written.has("name EN") ? row.values["name AR"] : row.values["name EN"]) || row.values["name EN"] || row.values["name AR"] || "";
    return `${fold(printed)}|${(row.values.price ?? "").trim()}`;
  };
  const rows = mergeRepeats(read.rows).flatMap(({ row, from }) => {
    const values = { ...row.values };
    const rowKeys = from.map(keyOf);
    keys.push(...choiceKeys(from));
    if (rowKeys.some((key) => before.has(key)) || have.has(fold(values["name EN"])) || have.has(fold(values["name AR"]))) {
      more.push(...laterChoices(draft.products, from, before));
      // a page read later may print the dish at another price: the menu keeps its own, marked for the owner to check
      for (const late of from.filter((each) => !before.has(keyOf(each)))) {
        const price = readHundredths(late.values.price ?? "");
        const dish = draft.products.find((product) => [late.values["name EN"], late.values["name AR"]].some((name) => fold(name) && [fold(product.title.en), fold(product.title.ar)].includes(fold(name))));
        if (dish && typeof price === "number" && price !== dish.priceMinor) unsure[dish.id] = ["price"];
      }
      keys.push(...rowKeys);
      return [];
    }
    keys.push(...rowKeys);
    if (!values.section?.trim()) values.section = DEFAULT_SECTION;
    const price = readHundredths(values.price ?? "");
    unpriced.push(price === null || price === undefined);
    if (price === null || price === undefined) values.price = "0";
    if (values["original price"] && readHundredths(values["original price"]) === undefined) values["original price"] = "";
    values["sold out"] = "";
    return [{ ...row, values }];
  });

  const categories = [...draft.categories];
  const added: CatalogProduct[] = [];
  let over = 0;
  previewRead({ ...read, rows }, draft, language).forEach((preview, index) => {
    const product = preview.product;
    if (!product) return;
    if (draft.products.length + added.length >= (draft.itemLimit ?? CATALOG_PRODUCT_LIMIT)) { over += 1; return; }
    const title = namesOf(preview.values.section, "section", language);
    let section = findSection(categories, title);
    if (!section) { section = newSection(title); categories.push(section); }
    const doubts: Doubt[] = [];
    if (unpriced[index] || rows[index]!.unsure?.includes("price")) doubts.push("price");
    if (rows[index]!.unsure?.some((column) => column === "name EN" || column === "name AR")) doubts.push("name");
    if (doubts.length) unsure[product.id] = doubts;
    added.push({ ...product, categoryIds: [section.id], visible: true, priceVisible: true, ...(unpriced[index] ? { priceMinor: null } : {}) });
  });
  const used = categories.filter((category) => draft.categories.includes(category) || added.some((product) => sectionOf(product) === category.id));
  return { draft: { ...draft, categories: used, products: [...draft.products, ...added] }, added, unsure, keys, more, over };
}

/** Pages of a reading that hold nothing: 1-based, only those that were meant to be a menu page. */
export function unreadPages(images: ReadonlyArray<{ status: string; rows: number }>): number[] {
  const bad = new Set(["menu_not_readable", "not_clear", "unsure", "too_large", "refused", "read_unsure", "menu_read"]);
  return images.flatMap((image, index) => (!image.rows && bad.has(image.status) ? [index + 1] : []));
}

export function move<T>(list: readonly T[], from: number, to: number): T[] {
  const next = [...list];
  if (from < 0 || from >= next.length || to < 0 || to >= next.length) return next;
  next.splice(to, 0, next.splice(from, 1)[0]!);
  return next;
}

/** A section saved: new or changed, at its place among the others. */
export function putSection(draft: CatalogDraft, section: CatalogCategory, at: number): CatalogDraft {
  const rest = draft.categories.filter((category) => category.id !== section.id);
  rest.splice(Math.max(0, Math.min(at, rest.length)), 0, section);
  return { ...draft, categories: rest };
}

/** A section gone. `merge`: all its items go into `into`. Else an item also in another section stays there, and only one
 *  that is nowhere else goes to `into` (none: there is no such item). */
export function removeSection(draft: CatalogDraft, id: string, into: string | null, merge = false): CatalogDraft {
  return {
    ...draft,
    categories: draft.categories.filter((category) => category.id !== id),
    products: draft.products.map((product) => !product.categoryIds?.includes(id) ? product
      : { ...product, categoryIds: [...new Set(product.categoryIds.flatMap((each) => each !== id ? [each] : into && (merge || product.categoryIds!.length === 1) ? [into] : []))] }),
  };
}

export type Pasted = { section: string; name: string; priceMinor: number | null };

/** A currency written after a price; only after a number, so "Waffle" and "Apple" keep their last letters. */
const CURRENCY = /([0-9٠-٩۰-۹])\s*(?:egp|le|l\.e|sar|aed|qar|usd|eur|gbp|جنيه|ج\.م|ج|ريال|درهم)\.?\s*$/i;
const PRICE_AT_END = /^(.*?)[\s\-–—:=.…|]+([0-9٠-٩۰-۹]+(?:[.,،٫][0-9٠-٩۰-۹]{1,2})?)$/;

/**
 * A list pasted from a sheet or notes: one item a line, its price after it. When any line has a price, a line without one
 * is a section's name; a line ending with ":" is always a section's name. A line named in `asItems` is an item instead.
 * `empty` are the section lines no item came under: a section with no items is not added, so the screen says which.
 */
export function readPaste(text: string, asItems: ReadonlySet<string> = new Set()): { items: Pasted[]; empty: string[] } {
  const lines = text.split(/\r?\n/).map((line) => line.replace(/\t+/g, " ").trim()).filter(Boolean).map((line) => {
    const match = PRICE_AT_END.exec(line.replace(CURRENCY, "$1"));
    const price = match ? readHundredths(match[2]!) : null;
    return match && typeof price === "number" && match[1]!.trim() ? { name: match[1]!.trim(), priceMinor: price } : { name: line.replace(CURRENCY, "$1").trim(), priceMinor: null };
  });
  const priced = lines.some((line) => line.priceMinor !== null);
  let section = "";
  const headings: string[] = [];
  const items = lines.flatMap((line) => {
    const heading = /[:：]$/.test(line.name) || (priced && line.priceMinor === null);
    const name = heading ? line.name.replace(/[:：]+$/, "").trim() : line.name;
    if (heading && !asItems.has(name)) { section = name; headings.push(name); return []; }
    return name ? [{ section, name: name.slice(0, 200), priceMinor: line.priceMinor }] : [];
  });
  const used = new Set(items.map((item) => item.section));
  return { items, empty: [...new Set(headings)].filter((name) => name && !used.has(name)) };
}

export const readList = (text: string): Pasted[] => readPaste(text).items;

/** Pasted items added to the menu; a line under no heading goes to `fallback`'s name, or "Menu". */
export function addList(draft: CatalogDraft & { itemLimit?: number }, list: readonly Pasted[], language: Lang): CatalogDraft {
  const categories = [...draft.categories];
  const products = [...draft.products];
  for (const entry of list) {
    if (products.length >= (draft.itemLimit ?? CATALOG_PRODUCT_LIMIT)) break;
    const title = namesOf(entry.section || DEFAULT_SECTION, "section", language);
    let section = findSection(categories, title);
    if (!section) { section = newSection(title); categories.push(section); }
    products.push(newItem(namesOf(entry.name, "item", language), section.id, entry.priceMinor, products));
  }
  return { ...draft, categories, products };
}

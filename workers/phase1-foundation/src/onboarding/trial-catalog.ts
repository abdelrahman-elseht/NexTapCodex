// Owns turning the menu reader's rows into a catalog draft for the staff onboarding trial (trial.ts): one product per named row with its
// price, its option groups and details exactly as the reader validated them (menu-options.ts), one category per section, unique ids
// and product codes, and the product cap (`CATALOG_PRODUCT_LIMIT`, which `validateCatalogInputForLanguage` enforces) kept by saving the first
// products up to it and naming the rest, the menu's Extras add-on groups (menu-extras.ts) added to the products of the sections they name. Rows the reader was unsure of are kept and listed. Excludes reading the menu (menu.ts) and saving (domain/catalog.ts).
import { CATALOG_PRODUCT_LIMIT } from "../domain/catalog-limits";
import type { CatalogCategoryInput, CatalogProductInput } from "../domain/catalog";
import { CATALOG_OPTIONS_MAX_BYTES, catalogOptionsBytes } from "../domain/catalog-validation";
import type { ImportColumn, ReviewedRow } from "./import-rows";
import type { ReadAddOn } from "./menu-extras";
import { localize, type PageLanguage, type RowNote } from "./menu-options";

export const TRIAL_PRODUCT_LIMIT = CATALOG_PRODUCT_LIMIT;
/** Notes that mean something the menu printed did not reach the catalog (the CSV note is about the importer's cell, not the catalog). */
const DROP_NOTES: readonly RowNote[] = ["options_dropped", "options_over_cap", "sizes_need_price", "details_dropped"];

export interface TrialCatalog {
  categories: CatalogCategoryInput[];
  products: CatalogProductInput[];
  /** Rows kept in the catalog that the reader marked unsure, with the columns it was unsure of. */
  unsure: Array<{ name: string; columns: ImportColumn[] }>;
  /** Names of the rows past the product limit: not saved. */
  overLimit: string[];
  /** Rows kept without something the menu printed (an option group, details, sizes with no price). */
  dropped: Array<{ name: string; notes: RowNote[] }>;
  /** Rows with no name at all: nothing to save them under. */
  unnamed: number;
  optionGroups: number;
}

/** A text per language, the page's own language always present (the catalog's validators), copied from the other when only that one was read. */
function localized(ar: string, en: string, language: PageLanguage, max: number): Record<string, string> | undefined {
  const own = { ar: ar.trim().slice(0, max).trim(), en: en.trim().slice(0, max).trim() };
  if (!own.ar && !own.en) return undefined;
  return { ...(own.ar ? { ar: own.ar } : {}), ...(own.en ? { en: own.en } : {}), ...(own[language] ? {} : { [language]: own.ar || own.en }) };
}

/** `token` makes every id unique across pages (product and category ids are global in D1). A product takes each add-on of its section whose group still fits the options cap. */
export function catalogFromRows(rows: readonly ReviewedRow[], language: PageLanguage, token: string, addOns: readonly ReadAddOn[] = []): TrialCatalog {
  const named = rows.flatMap((row) => {
    const title = localized(row.values["name AR"], row.values["name EN"], language, 200);
    return title ? [{ row, title }] : [];
  });
  const kept = named.slice(0, TRIAL_PRODUCT_LIMIT);
  const label = (title: Record<string, string>) => title[language] ?? Object.values(title)[0] ?? "";
  const categoryIds = new Map<string, string>();
  const categories: CatalogCategoryInput[] = [];
  const products = kept.map(({ row, title }, index): CatalogProductInput => {
    const section = row.values.section.trim();
    if (section && !categoryIds.has(section)) {
      categoryIds.set(section, `${token}-c${categoryIds.size + 1}`);
      categories.push({ id: categoryIds.get(section)!, title: localize(section.slice(0, 200), language) as Record<string, string> });
    }
    const price = row.values.price.trim() === "" ? null : Math.round(Number(row.values.price) * 100);
    const priceMinor = price !== null && Number.isSafeInteger(price) && price >= 0 ? price : null;
    const description = localized(row.values["description AR"], row.values["description EN"], language, 2000);
    const options = addOns.filter((addOn) => section && addOn.sections.includes(section)).reduce((groups, addOn) =>
      (catalogOptionsBytes([...groups, addOn.group]) <= CATALOG_OPTIONS_MAX_BYTES ? [...groups, addOn.group] : groups), row.options);
    return { id: `${token}-p${index + 1}`, productCode: `P${String(index + 1).padStart(3, "0")}`, title, ...(description ? { description } : {}),
      ...(row.details ? { details: row.details } : {}), options, priceMinor, visible: true, priceVisible: priceMinor !== null,
      categoryIds: section ? [categoryIds.get(section)!] : [] };
  });
  return { categories, products,
    unsure: kept.filter(({ row }) => row.unsure.length).map(({ row, title }) => ({ name: label(title), columns: row.unsure })),
    overLimit: named.slice(TRIAL_PRODUCT_LIMIT).map(({ title }) => label(title)),
    dropped: kept.flatMap(({ row, title }) => { const notes = row.notes.filter((note) => DROP_NOTES.includes(note)); return notes.length ? [{ name: label(title), notes }] : []; }),
    unnamed: rows.length - named.length, optionGroups: products.reduce((sum, product) => sum + product.options.length, 0) };
}

// Owns the rules of the new setup's "prices" screen: putting what was typed onto an item (only what the Worker would
// accept), the order of a section's items (hard to read first), the line under an item's name, and doing one thing to
// several chosen items with its Undo. Pure. Excludes the screen (prices.tsx) and saving (use-menu.ts).
import { toCatalogPayload, choiceLabel, type CatalogDetails, type CatalogDraft, type CatalogProduct } from "@/apps/owner/screens/catalog/catalog-model";
import { MAX_PRICE_MINOR } from "@/workers/phase1-foundation/src/domain/catalog-limits";
import { validateCatalogInputForLanguage } from "@/workers/phase1-foundation/src/domain/catalog-validation";
import { readPrice } from "./menu-fields";
import { movedTo, say, sectionOf, type Lang } from "./menu-model";

/** What was typed for one item and is not saved yet, exactly as typed. */
export type Typed = { price?: string; en?: string; ar?: string; descEn?: string; descAr?: string; code?: string; details?: CatalogDetails };
export type TypedKey = keyof Typed;

/** A price above what one item may cost, which the menu's save would take but the Worker's own item edit refuses. */
export const tooHigh = (typed: string) => (readPrice(typed) ?? 0) > MAX_PRICE_MINOR;
export const highestPrice = (locale: Lang) => (locale === "en" ? "The highest price is 1,000,000." : "أعلى سعر 1,000,000.");

/** The currency after a price on these screens: the approved drawing writes the pound as a word in Arabic. */
export const ownCurrency = (guest: string) => (guest === "ج.م" ? "جنيه" : guest);
/** A price of 0 is a price: the guest page shows it as such, so the owner is told in those words. */
export const zeroWords = (locale: Lang, guest: string) => (locale === "en" ? `Guests see “0.00 ${guest}”` : `يرى العميل «0.00 ${guest}»`);

/** Keys that are saved together. */
const GROUPS: ReadonlyArray<ReadonlyArray<TypedKey>> = [["price"], ["en", "ar"], ["descEn", "descAr"], ["code"], ["details"]];

function accepted(draft: CatalogDraft, product: CatalogProduct, language: Lang): boolean {
  if (draft.products.some((other) => other.id !== product.id && other.productCode === product.productCode)) return false;
  try {
    validateCatalogInputForLanguage(toCatalogPayload({ categories: draft.categories, products: [product] }) as never, language);
    return true;
  } catch { return false; }
}

function put(product: CatalogProduct, typed: Typed, keys: ReadonlyArray<TypedKey>): CatalogProduct | null {
  if (keys.includes("price")) {
    const priceMinor = readPrice(typed.price!);
    if (priceMinor === undefined || tooHigh(typed.price!)) return null;
    return { ...product, priceMinor, ...(priceMinor !== null && product.priceMinor === null ? { priceVisible: true } : {}) };
  }
  if (keys.includes("en") || keys.includes("ar")) return { ...product, title: { en: (typed.en ?? product.title.en ?? "").trim(), ar: (typed.ar ?? product.title.ar ?? "").trim() } };
  if (keys.includes("descEn") || keys.includes("descAr")) {
    return { ...product, description: { ...product.description, ...(typed.descEn === undefined ? {} : { en: typed.descEn }), ...(typed.descAr === undefined ? {} : { ar: typed.descAr }) } };
  }
  if (keys.includes("code")) return { ...product, productCode: typed.code!.trim() };
  return { ...product, details: typed.details! };
}

/** The item with what was typed, leaving out what could not be saved: `bad` names that, `used` what went in. */
export function applyTyped(draft: CatalogDraft, product: CatalogProduct, typed: Typed, language: Lang): { next: CatalogProduct; used: TypedKey[]; bad: TypedKey[] } {
  let next = product;
  const used: TypedKey[] = [], bad: TypedKey[] = [];
  for (const group of GROUPS) {
    const keys = group.filter((key) => typed[key] !== undefined);
    if (!keys.length) continue;
    const changed = put(next, typed, keys);
    if (changed && accepted(draft, changed, language)) { next = changed; used.push(...keys); } else bad.push(...keys);
  }
  return { next, used, bad };
}

/** The items of a section, or of no section (""), in menu order. */
export function itemsOf(menu: CatalogDraft, sectionId: string): CatalogProduct[] {
  const known = new Set(menu.categories.map((category) => category.id));
  return menu.products.filter((product) => (sectionId ? product.categoryIds?.includes(sectionId) : !product.categoryIds?.some((id) => known.has(id))));
}

/** The items with no price, which guests do not see until they have one. */
export const unpricedOf = (menu: CatalogDraft): CatalogProduct[] => menu.products.filter((product) => product.visible && sectionOf(product) && product.priceMinor === null);

/** The section's items with those that were hard to read first; the rest keep their order. */
export function doubtfulFirst(items: readonly CatalogProduct[], doubted: ReadonlySet<string>): CatalogProduct[] {
  return [...items.filter((product) => doubted.has(product.id)), ...items.filter((product) => !doubted.has(product.id))];
}

/** The line under an item's name: its description, else the choices of its first group. */
export function subLine(product: CatalogProduct, locale: Lang): string {
  const description = say(product.description, locale);
  if (description) return description;
  return (product.options[0]?.values ?? []).map((choice) => choiceLabel(choice, locale) || choiceLabel(choice, locale === "en" ? "ar" : "en")).filter(Boolean).join(locale === "en" ? ", " : "، ");
}

/** `from`: the section the items were picked under. */
export type Bulk = { kind: "move"; to: string; from?: string } | { kind: "price"; priceMinor: number } | { kind: "visible"; on: boolean } | { kind: "delete" };
type Change = (draft: CatalogDraft) => CatalogDraft;

function fields(product: CatalogProduct, action: Exclude<Bulk, { kind: "delete" }>): Partial<CatalogProduct> {
  if (action.kind === "move") return { categoryIds: movedTo(product, action.to, action.from) };
  if (action.kind === "visible") return { visible: action.on };
  return { priceMinor: action.priceMinor, priceVisible: true };
}

/** One thing done to the chosen items, and the change that takes it back. Both give the same result when made again. */
export function bulk(menu: CatalogDraft, ids: ReadonlySet<string>, action: Bulk): { change: Change; undo: Change } {
  const before = menu.products.map((product, at) => ({ product, at })).filter(({ product }) => ids.has(product.id));
  if (action.kind === "delete") {
    return {
      change: (draft) => ({ ...draft, products: draft.products.filter((product) => !ids.has(product.id)) }),
      undo: (draft) => {
        const products = [...draft.products];
        for (const { product, at } of before) if (!products.some((each) => each.id === product.id)) products.splice(Math.min(at, products.length), 0, product);
        return { ...draft, products };
      },
    };
  }
  const was = new Map(before.map(({ product }) => [product.id, product]));
  return {
    change: (draft) => ({ ...draft, products: draft.products.map((product) => (ids.has(product.id) ? { ...product, ...fields(product, action) } : product)) }),
    undo: (draft) => ({
      ...draft,
      products: draft.products.map((product) => {
        const old = was.get(product.id);
        if (!old) return product;
        if (action.kind === "move") return { ...product, categoryIds: old.categoryIds ?? [] };
        if (action.kind === "visible") return { ...product, visible: old.visible };
        return { ...product, priceMinor: old.priceMinor, priceVisible: old.priceVisible };
      }),
    }),
  };
}

// Owns how the free item is named when it is picked from the menu (its name is copied into the program, so the database
// keeps only the words), which menu item or category those words came from, and reading the menu for the two pages
// that show it (free-pages.tsx). One read of the draft menu and one of the page's currency.
import { useEffect, useState } from "react";
import { ownerGet } from "../../api";
import type { CatalogCategory, CatalogProduct, Localized } from "../catalog/catalog-model";
import { currencyLabel, pageCurrency } from "../live-editor/editors/currency";

/** The longest name of a free item the program takes (routes/owner-loyalty.ts). */
const LONGEST = 60;
const fit = (words: string, name: string) => (words.length <= LONGEST ? words : name.slice(0, LONGEST).trim());
const both = (title: Partial<Localized>) => ({ en: (title.en || title.ar || "").trim(), ar: (title.ar || title.en || "").trim() });

/** The words a new program starts with, before anything was picked: "Turn stamps on" then opens the picker first. */
export const UNPICKED = "A free drink";

export type FreeWords = { rewardEn: string; rewardAr: string };

/** "A free Spanish latte" and "سبانش لاتيه هدية". */
export function itemWords(title: Partial<Localized>): FreeWords {
  const name = both(title);
  return { rewardEn: fit(`A free ${name.en}`, name.en), rewardAr: fit(`${name.ar} هدية`, name.ar) };
}

/** Any one item of a category. */
export function categoryWords(title: Partial<Localized>): FreeWords {
  const name = both(title);
  return { rewardEn: fit(`A free item from ${name.en}`, name.en), rewardAr: fit(`صنف من ${name.ar} هدية`, name.ar) };
}

export type Menu = { categories: CatalogCategory[]; products: CatalogProduct[]; currency: string;
  /** The currency as each language writes it, for a gift's name. */ units?: { en: string; ar: string } };
export type Picked = { product: CatalogProduct } | { category: CatalogCategory } | null;

/** What the program's words name on the menu today; null for words written only for stamps. */
export function picked(rewardEn: string, menu: Menu): Picked {
  const product = menu.products.find((one) => itemWords(one.title).rewardEn === rewardEn);
  if (product) return { product };
  const category = menu.categories.find((one) => categoryWords(one.title).rewardEn === rewardEn);
  return category ? { category } : null;
}

/** The items customers can see: shown and in a category. */
export function seen(products: CatalogProduct[], categories: CatalogCategory[]): CatalogProduct[] {
  return products.filter((one) => one.visible !== false && (one.title.en || one.title.ar) && categories.some((category) => one.categoryIds?.includes(category.id)));
}

export const priceWords = (product: CatalogProduct, currency: string) => product.priceVisible === false || product.priceMinor === null || product.priceMinor === undefined
  ? "" : `${Number.isInteger(product.priceMinor / 100) ? product.priceMinor / 100 : (product.priceMinor / 100).toFixed(2)} ${currency}`;

/** undefined while loading, null when it could not be read. */
export function useMenu(businessId: string, pageId: string, locale: "en" | "ar", wanted: boolean): { menu: Menu | null | undefined; retry: () => void } {
  const [menu, setMenu] = useState<Menu | null | undefined>(undefined);
  const [tries, setTries] = useState(0);
  useEffect(() => {
    if (!wanted) return;
    let live = true;
    void Promise.all([
      ownerGet<{ categories: CatalogCategory[]; products: CatalogProduct[] }>(businessId, pageId, "/catalog"),
      ownerGet<{ sections?: Array<{ kind?: string; content?: { currency?: unknown } }> }>(businessId, pageId, "/draft").catch(() => null),
    ]).then(([catalog, page]) => {
      if (!live) return;
      const content = page?.sections?.find((section) => section.kind === "profile-view")?.content;
      setMenu({ categories: catalog.categories, products: seen(catalog.products, catalog.categories), currency: currencyLabel(pageCurrency(content), locale),
        units: { en: currencyLabel(pageCurrency(content), "en"), ar: currencyLabel(pageCurrency(content), "ar") } });
    }, () => { if (live) setMenu(null); });
    return () => { live = false; };
  }, [businessId, pageId, locale, wanted, tries]);
  return { menu, retry: () => { setMenu(undefined); setTries((now) => now + 1); } };
}

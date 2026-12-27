// Owns what happens when the stored catalog was changed elsewhere while this screen held edits: their draft, with what
// was changed here kept on top, field by field. Pure; sending is save-changes.tsx. Only product fields can differ on this
// screen: adding, deleting, moving and category changes are sent at once and are repeated by the owner if refused.
import { tidy, toCatalogPayload, type CatalogDraft, type CatalogProduct, type Locale } from "./catalog-model";

/** A product as a save would store it, so that filled-in defaults and key order do not count. */
const stored = (product: CatalogProduct) => tidy(toCatalogPayload({ categories: [], products: [product] }).products[0]) as Record<string, unknown>;
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** The products here that a save would store differently from `base`. */
export function changedProducts(base: CatalogProduct[], now: CatalogProduct[]): CatalogProduct[] {
  const before = new Map(base.map((product) => [product.id, product]));
  return now.filter((product) => {
    const was = before.get(product.id);
    return was !== undefined && was !== product && !same(stored(was), stored(product));
  });
}

// Fields that only make sense together: a price with whether it shows, a photo with its type.
const TOGETHER = [["priceMinor", "priceVisible"], ["imageAssetId", "imageContentType"]] as const;

/** `both`: changed here and elsewhere in the same field (this screen's is kept). `gone`: changed here, deleted elsewhere. */
export function mergeDraft<T extends CatalogDraft>(base: CatalogDraft, mine: CatalogDraft, theirs: T): { draft: T; both: CatalogProduct[]; gone: CatalogProduct[] } {
  const before = new Map(base.products.map((product) => [product.id, product]));
  const changed = new Map(changedProducts(base.products, mine.products).map((product) => [product.id, product]));
  const both: CatalogProduct[] = [];
  const products = theirs.products.map((other) => {
    const own = changed.get(other.id);
    if (!own) return other;
    const was = before.get(other.id)!;
    const [a, b, c] = [stored(was), stored(own), stored(other)];
    const merged: Record<string, unknown> = { ...other };
    const taken = new Set<string>();
    for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
      if (same(a[key], b[key])) continue;
      if (!same(a[key], c[key]) && !same(b[key], c[key]) && !both.includes(own)) both.push(own);
      for (const name of TOGETHER.find((pair) => (pair as readonly string[]).includes(key)) ?? [key]) taken.add(name);
    }
    for (const key of taken) merged[key] = (own as unknown as Record<string, unknown>)[key];
    return merged as CatalogProduct;
  });
  const kept = new Set(theirs.products.map((product) => product.id));
  return { draft: { ...theirs, products }, both, gone: [...changed.values()].filter((product) => !kept.has(product.id)) };
}

export function changedElsewhereText(locale: Locale, both: string[], gone: string[]): string {
  const en = locale === "en";
  const list = (names: string[]) => names.slice(0, 3).join(en ? ", " : "، ");
  return [
    en ? "Your products were changed somewhere else. Those changes are loaded now and yours are kept. Press again to save."
      : "تغيّرت المنتجات من مكان آخر. حُمّلت تلك التغييرات الآن واحتُفظ بتعديلاتك. اضغط مرة أخرى للحفظ.",
    both.length ? en ? `Changed in both places, yours is shown: ${list(both)}.` : `تغيّر في المكانين والمعروض تعديلك: ${list(both)}.` : "",
    gone.length ? en ? `Deleted somewhere else: ${list(gone)}.` : `حُذف من مكان آخر: ${list(gone)}.` : "",
  ].filter(Boolean).join(" ");
}

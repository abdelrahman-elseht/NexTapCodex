// Owns what happens when the stored catalog was changed elsewhere while this screen held edits: their draft, with what
// was changed here kept on top: product fields one by one, menu times one by one, and a section's ticked times. Pure;
// sending is save-changes.tsx. Adding, deleting, moving and other category changes are sent at once and are repeated by the
// owner if refused.
import { tidy, toCatalogPayload, type CatalogDraft, type CatalogProduct, type Locale } from "./catalog-model";
import { USUAL } from "@/workers/phase1-foundation/src/domain/menu-times";
import { keptTimes } from "./menu-times/model";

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

/** A time changed, added or deleted here is as it is here, whatever was done to it elsewhere; every other one is as stored. */
function mergeTimes(base: CatalogDraft, mine: CatalogDraft, theirs: CatalogDraft) {
  const was = new Map((base.menuTimes ?? []).map((time) => [time.id, time]));
  const own = new Map((mine.menuTimes ?? []).map((time) => [time.id, time]));
  const changed = (id: string) => !same(tidy(was.get(id)), tidy(own.get(id)));
  const stored = new Set((theirs.menuTimes ?? []).map((time) => time.id));
  return [...(theirs.menuTimes ?? []).flatMap((time) => !changed(time.id) ? [time] : own.has(time.id) ? [own.get(time.id)!] : []),
    ...(mine.menuTimes ?? []).filter((time) => !stored.has(time.id) && changed(time.id))];
}

/** A record's times without the ids of times that are gone; `allDay` is what one with none left holds. One left with USUAL alone has no list. */
function known<R extends { times?: string[] | null }>(record: R, ids: ReadonlySet<string>, allDay: string[] | null): R {
  if (!record.times?.some((id) => !ids.has(id))) return record;
  const left = record.times.filter((id) => ids.has(id));
  return { ...record, times: !left.length ? allDay : left.every((id) => id === USUAL) ? null : left };
}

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
  const times = mergeTimes(base, mine, theirs);
  const ids = new Set([USUAL, ...times.map((time) => time.id)]);
  const list = (section: { times?: string[] | null } | undefined) => section?.times?.length ? section.times : null;
  const categories = theirs.categories.map((category) => {
    const was = base.categories.find((one) => one.id === category.id), own = mine.categories.find((one) => one.id === category.id);
    return known(was && own && !same(list(was), list(own)) ? { ...category, times: list(own) } : category, ids, null);
  });
  const draft = { ...theirs, categories, products: products.map((product) => known(product, ids, [])),
    ...(theirs.menuTimes || times.length ? { menuTimes: keptTimes(times) } : {}) };
  return { draft, both, gone: [...changed.values()].filter((product) => !kept.has(product.id)) };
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

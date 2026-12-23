// Owns the "ready in" rules of the wizard's options step: one time per menu section (suggested, red until the owner confirms it) with an optional
// time per item, read back from the items' stored "Ready in" fact on a return visit, and written as that fact on every item of the section. Pure: no DOM, no network.
// Excludes the suggestion call (api.ts), the state (use-options.ts), the layout (steps/prep-times.tsx) and the fact's wording (domain/prep-time.ts).
import type { CatalogDraft, CatalogProduct } from "@/apps/owner/screens/catalog/catalog-model";
import { prepMinutesOf, withPrepMinutes } from "@/workers/phase1-foundation/src/domain/prep-time";
import type { PrepSuggestion } from "./api";

/** One section's row: its time, whether the owner has confirmed it (a suggestion is red until then), and the items that differ from it (`overrides`, by product id). */
export type PrepRow = { key: string; title: string; minutes: number; confirmed: boolean; source: "model" | "default" | "saved";
  items: Array<{ id: string; name: string }>; overrides: Record<string, number> };

/** The rows: a section whose items already carry a "Ready in" fact starts from it (the most common value, the others as overrides) and counts as confirmed;
 *  every other section starts from the suggestion for it (unsure), or is left out when there is none. */
export function prepRowsOf(sections: Array<{ key: string; title: string; products: CatalogProduct[] }>, suggestions: readonly PrepSuggestion[], locale: "ar" | "en"): PrepRow[] {
  return sections.flatMap((section): PrepRow[] => {
    const items = section.products.map((product) => ({ id: product.id, name: product.title[locale] || product.title.en || product.title.ar }));
    const saved = section.products.flatMap((product) => { const minutes = prepMinutesOf(product.details); return minutes === null ? [] : [[product.id, minutes] as const]; });
    if (saved.length) {
      const counts = new Map<number, number>();
      for (const [, minutes] of saved) counts.set(minutes, (counts.get(minutes) ?? 0) + 1);
      const common = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]![0];
      return [{ key: section.key, title: section.title, minutes: common, confirmed: true, source: "saved", items, overrides: Object.fromEntries(saved.filter(([, minutes]) => minutes !== common)) }];
    }
    const suggestion = suggestions.find((entry) => entry.key === section.key);
    return suggestion ? [{ key: section.key, title: section.title, minutes: suggestion.minutes, confirmed: false, source: suggestion.source, items, overrides: {} }] : [];
  });
}

/** The catalog with each row's time written as the "Ready in" fact on its items (an item's own override wins). Items outside the rows are untouched. */
export function applyPrepRows(catalog: CatalogDraft, rows: readonly PrepRow[]): CatalogDraft {
  const minutesOf = new Map(rows.flatMap((row) => row.items.map((item) => [item.id, row.overrides[item.id] ?? row.minutes] as const)));
  return { ...catalog, products: catalog.products.map((product) => {
    const minutes = minutesOf.get(product.id);
    if (minutes === undefined || prepMinutesOf(product.details) === minutes) return product;
    const details = withPrepMinutes(product.details, minutes);
    const rest = { ...product };
    delete rest.details;
    return details ? { ...rest, details } : rest;
  }) };
}

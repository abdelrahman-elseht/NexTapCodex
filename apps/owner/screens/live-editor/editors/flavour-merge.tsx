// Owns offering, in the menu import preview, to merge items that differ only by flavour, topping or colour into one item with a choice (owner decision
// 2026-12-21: "Nutella Waffle" and "Strawberry Waffle" become one Waffle with its flavours, like the colours of a clothes item). Each family found
// (workers/.../onboarding/flavour-families.ts) is a card the owner merges or keeps with one tap; nothing merges without that tap. A merged row is the
// first item's row with the dish as its name and the lowest price; each flavour keeps what a guest pays as its added price. Excludes the import itself.
import { useMemo, useState } from "react";
import { Button } from "@/apps/shared/components/ui/button";
import { flavourFamilies, familyReady, mergeFamily, type FlavourFamily } from "@/workers/phase1-foundation/src/onboarding/flavour-families";
import type { CatalogProduct, Locale } from "@/apps/owner/screens/catalog/catalog-model";
import type { ImportPreviewRow } from "./catalog-import";
import { arCount } from "@/apps/shared/plural";

const keyOf = (family: FlavourFamily) => family.members.map((member) => member.id).join("|");
const word = (text: { en?: string | undefined; ar?: string | undefined }, locale: Locale) => text[locale] || text.en || text.ar || "";

/** The rows with one family merged: the first member's row holds the merged item, named the dish, at the lowest price; the other members' rows go. */
export function mergeRows(rows: readonly ImportPreviewRow[], family: FlavourFamily): ImportPreviewRow[] {
  const products = rows.flatMap((row) => row.product ? [row.product] : []);
  const merged = mergeFamily<CatalogProduct>(products, family).find((product) => product.id === family.members[0]!.id);
  if (!merged) return [...rows];
  const members = new Set(family.members.map((member) => member.id));
  const cheapest = rows.filter((row) => row.product && members.has(row.product.id)).sort((a, b) => (a.product!.priceMinor ?? 0) - (b.product!.priceMinor ?? 0))[0];
  return rows.flatMap((row) => {
    if (!row.product || !members.has(row.product.id)) return [row];
    if (row.product.id !== merged.id) return [];
    return [{ ...row, product: merged, values: { ...row.values, "name EN": family.base.en ?? "", "name AR": family.base.ar ?? "", price: cheapest?.values.price ?? row.values.price } }];
  });
}

/** One card per family: the dish, its flavours, and Merge or Keep separate. */
export function FlavourMerge({ rows, language, locale, onRows }: { rows: readonly ImportPreviewRow[]; language: "en" | "ar"; locale: Locale; onRows: (rows: ImportPreviewRow[]) => void }) {
  const [kept, setKept] = useState<ReadonlySet<string>>(new Set());
  const families = useMemo(() => flavourFamilies(rows.flatMap((row) => row.product ? [row.product] : []), language)
    .filter((family) => familyReady(family, language) && !kept.has(keyOf(family))), [rows, language, kept]);
  if (!families.length) return null;
  return <section className="grid gap-2" aria-label={locale === "ar" ? "أصناف باختيارات" : "Items with flavours"}>
    {families.map((family) => <div key={keyOf(family)} className="grid gap-2 rounded-md border bg-muted/40 p-3 text-sm" data-testid="flavour-family">
      <p className="font-medium">{locale === "ar"
        ? `دمج ${arCount(family.members.length, ["صنف واحد", "صنفين", "أصناف", "صنفًا"])} في صنف واحد "${word(family.base, locale)}" باختيارات؟`
        : `Merge ${family.members.length} items into one "${word(family.base, locale)}" with choices?`}</p>
      <p className="text-muted-foreground">{family.members.map((member) => word(member.flavour, locale)).join(" · ")}</p>
      <p className="text-xs text-muted-foreground">{locale === "ar" ? "كل اختيار يحتفظ بسعره، والعميل يختار واحدًا." : "Each choice keeps its price, and guests pick one."}</p>
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" onClick={() => onRows(mergeRows(rows, family))}>{locale === "ar" ? "ادمج" : "Merge"}</Button>
        <Button type="button" size="sm" variant="outline" onClick={() => setKept((current) => new Set([...current, keyOf(family)]))}>{locale === "ar" ? "اتركها منفصلة" : "Keep separate"}</Button>
      </div>
    </div>)}
  </section>;
}

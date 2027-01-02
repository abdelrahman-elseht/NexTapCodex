// Owns the whole menu to tick items in: by category, with a search. Shared by "From your menu" (add-from-menu.tsx) and the items of a special
// menu (menu-times/menu-sheet.tsx). It holds only the search; the window around it holds the ticks and saves them.
import { useState } from "react";
import { Check, Search, X } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { Input } from "@/apps/shared/components/ui/input";
import { cn } from "@/apps/shared/utils";
import type { CatalogCategory, CatalogProduct, Locale } from "./catalog-model";
import { headingOf, matches } from "./product-list";
import { nameOf, ProductThumb } from "./product-row";

const text = (locale: Locale, en: string, ar: string) => locale === "en" ? en : ar;

/** An item whose tick cannot be changed here: how it stands, and why. */
export type FixedTick = { on: boolean; why: string };

export function ItemTicks({ businessId, pageId, locale, categories, products, ticked, fixed, onToggle }: {
  businessId: string; pageId: string; locale: Locale; categories: readonly CatalogCategory[]; products: readonly CatalogProduct[];
  ticked: readonly string[]; fixed: (product: CatalogProduct) => FixedTick | null; onToggle: (id: string) => void;
}) {
  const [query, setQuery] = useState("");
  const found = products.filter((product) => matches(product, query));
  const groups = [...categories.map((entry) => ({ id: entry.id, name: entry.title[locale] || entry.title.en || entry.title.ar || entry.id })), { id: "", name: text(locale, "No category", "بلا فئة") }]
    .map((group) => ({ ...group, rows: found.filter((product) => headingOf(product, [...categories]) === group.id) })).filter((group) => group.rows.length);

  return <>
    <div data-help="tour.ticks.search" className="relative">
      <Search aria-hidden="true" className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
      <Input type="search" value={query} onChange={(event) => setQuery(event.target.value)} aria-label={text(locale, "Search your menu", "ابحث في قائمتك")}
        placeholder={text(locale, "Search your menu", "ابحث في قائمتك")} className="h-12 border-0 bg-muted ps-10 pe-12 text-base [&::-webkit-search-cancel-button]:hidden" />
      {query && <Button type="button" variant="ghost" size="touch-icon" className="absolute inset-y-0 end-0.5 my-auto" aria-label={text(locale, "Clear the search", "امسح البحث")} onClick={() => setQuery("")}><X aria-hidden="true" /></Button>}
    </div>
    {!groups.length && <p className="py-4 text-center text-sm text-muted-foreground">{text(locale, "No product matches this search.", "لا يوجد منتج يطابق البحث.")}</p>}
    {groups.map((group) => <div key={group.id} role="group" aria-label={group.name} className="grid">
      <h3 className="text-xs font-semibold text-muted-foreground">{group.name}</h3>
      {group.rows.map((product) => {
        const held = fixed(product), on = held ? held.on : ticked.includes(product.id);
        return <button key={product.id} type="button" role="checkbox" aria-checked={on} disabled={Boolean(held)} data-help={held ? undefined : "tour.ticks.item"} data-tick={product.id} onClick={() => onToggle(product.id)}
          className={cn("flex min-h-12 items-center gap-3 border-b py-1.5 text-start outline-none focus-visible:ring-3 focus-visible:ring-ring/50", held && "text-muted-foreground")}>
          <span aria-hidden="true" className={cn("flex size-6 shrink-0 items-center justify-center rounded-md border", on && (held ? "bg-muted" : "border-foreground bg-foreground text-background"))}>{on && <Check className="size-4" />}</span>
          <ProductThumb businessId={businessId} pageId={pageId} locale={locale} product={product} className={cn("size-9", held && "opacity-50")} />
          <span className="grid min-w-0 flex-1">
            <span className="break-words text-sm font-semibold">{nameOf(product, locale)}</span>
            {held && <span className="break-words text-xs">{held.why}</span>}
          </span>
        </button>;
      })}
    </div>)}
  </>;
}

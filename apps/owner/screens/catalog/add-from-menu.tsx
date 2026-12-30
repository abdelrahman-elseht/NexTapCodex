// Owns the window behind "Add here" then "From your menu": the whole menu by category with a search and ticks, then
// "Add N items". The items already in the category stand ticked and cannot be ticked again. index.tsx saves and offers Undo.
import { useState } from "react";
import { Check, Search, X } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { Input } from "@/apps/shared/components/ui/input";
import { cn } from "@/apps/shared/utils";
import { arCount, enCount } from "@/apps/shared/plural";
import type { CatalogCategory, CatalogProduct, Locale } from "./catalog-model";
import { headingOf, matches } from "./product-list";
import { nameOf, ProductThumb } from "./product-row";
import { BottomSheet, SheetFrame } from "./sheet-parts";

const text = (locale: Locale, en: string, ar: string) => locale === "en" ? en : ar;

type Props = {
  businessId: string; pageId: string; locale: Locale;
  /** The category being filled. */
  category: CatalogCategory;
  categories: CatalogCategory[]; products: CatalogProduct[]; saving: boolean;
  /** Why the last press saved nothing. */
  error: string;
  onAdd: (ids: string[]) => void; onClose: () => void;
};

export function AddFromMenu({ businessId, pageId, locale, category, categories, products, saving, error, onAdd, onClose }: Props) {
  const [query, setQuery] = useState("");
  const [ticked, setTicked] = useState<string[]>([]);
  const nameOfCategory = (entry: CatalogCategory) => entry.title[locale] || entry.title.en || entry.title.ar || entry.id;
  const name = nameOfCategory(category);
  const holds = (product: CatalogProduct) => Boolean(product.categoryIds?.includes(category.id));
  // Counted from the menu as it is now: an item deleted or added elsewhere meanwhile is not sent.
  const chosen = products.filter((product) => ticked.includes(product.id) && !holds(product)).map((product) => product.id);
  const found = products.filter((product) => matches(product, query));
  const groups = [...categories.map((entry) => ({ id: entry.id, name: nameOfCategory(entry) })), { id: "", name: text(locale, "No category", "بلا فئة") }]
    .map((group) => ({ ...group, rows: found.filter((product) => headingOf(product, categories) === group.id) })).filter((group) => group.rows.length);
  const count = chosen.length;

  return <BottomSheet locale={locale} onClose={onClose}>
    <SheetFrame locale={locale} title={text(locale, `Add to ${name}`, `أضف إلى ${name}`)} onClose={onClose}
      footer={<>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <Button type="button" size="touch-lg" className="w-full text-base font-semibold" disabled={!count || saving} onClick={() => onAdd(chosen)}>
          {saving ? text(locale, "Saving…", "جارٍ الحفظ…")
            : !count ? text(locale, "Tick the items to add", "علّم على المنتجات لإضافتها")
              : text(locale, `Add ${enCount(count, "item")}`, `أضف ${arCount(count, ["منتجًا واحدًا", "منتجين", "منتجات", "منتجًا"])}`)}
        </Button>
      </>}>
      <div className="relative">
        <Search aria-hidden="true" className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input type="search" value={query} onChange={(event) => setQuery(event.target.value)} aria-label={text(locale, "Search your menu", "ابحث في قائمتك")}
          placeholder={text(locale, "Search your menu", "ابحث في قائمتك")} className="h-12 border-0 bg-muted ps-10 pe-12 text-base [&::-webkit-search-cancel-button]:hidden" />
        {query && <Button type="button" variant="ghost" size="touch-icon" className="absolute end-0.5 top-1/2 -translate-y-1/2" aria-label={text(locale, "Clear the search", "امسح البحث")} onClick={() => setQuery("")}><X aria-hidden="true" /></Button>}
      </div>
      {!groups.length && <p className="py-4 text-center text-sm text-muted-foreground">{text(locale, "No product matches this search.", "لا يوجد منتج يطابق البحث.")}</p>}
      {groups.map((group) => <div key={group.id} role="group" aria-label={group.name} className="grid">
        <h3 className="text-xs font-semibold text-muted-foreground">{group.name}</h3>
        {group.rows.map((product) => {
          const already = holds(product), on = already || ticked.includes(product.id);
          return <button key={product.id} type="button" role="checkbox" aria-checked={on} disabled={already}
            onClick={() => setTicked((now) => now.includes(product.id) ? now.filter((id) => id !== product.id) : [...now, product.id])}
            className={cn("flex min-h-12 items-center gap-3 border-b py-1.5 text-start outline-none focus-visible:ring-3 focus-visible:ring-ring/50", already && "text-muted-foreground")}>
            <span aria-hidden="true" className={cn("flex size-6 shrink-0 items-center justify-center rounded-md border", on && (already ? "bg-muted" : "border-foreground bg-foreground text-background"))}>{on && <Check className="size-4" />}</span>
            <ProductThumb businessId={businessId} pageId={pageId} locale={locale} product={product} className={cn("size-9", already && "opacity-50")} />
            <span className="grid min-w-0 flex-1">
              <span className="break-words text-sm font-semibold">{nameOf(product, locale)}</span>
              {already && <span className="break-words text-xs">{text(locale, `Already in ${name}`, `موجود في ${name}`)}</span>}
            </span>
          </button>;
        })}
      </div>)}
    </SheetFrame>
  </BottomSheet>;
}

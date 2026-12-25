// Owns the top of the Products page and the list under it: title with help and Add, the search box, the category tabs,
// and the products, those customers cannot see first. The rows are product-row.tsx.
import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { CircleHelp, Plus, Search } from "lucide-react";
import { EmptyState } from "@/apps/shared/data-state";
import { Button } from "@/apps/shared/components/ui/button";
import { Input } from "@/apps/shared/components/ui/input";
import { cn } from "@/apps/shared/utils";
import { plainDigits } from "@/apps/owner/number-text";
import { ShowPage, textLink } from "../../ui";
import type { CatalogCategory, CatalogProduct, Locale } from "./catalog-model";

const text = (locale: Locale, en: string, ar: string) => locale === "en" ? en : ar;

export function ProductsHeader({ locale, title, onAdd }: { locale: Locale; title: string; onAdd: (() => void) | null }) {
  const [help, setHelp] = useState(false);
  return <div className="mb-3 grid gap-1">
    <div className="flex items-center gap-2">
      <h1 className="min-w-0 flex-1 text-xl font-semibold tracking-tight">{title}</h1>
      <Button type="button" variant="secondary" size="touch-icon" data-help="tour.how" aria-expanded={help} aria-label={text(locale, "Help", "المساعدة")} onClick={() => setHelp(!help)}>
        <CircleHelp aria-hidden="true" className="size-5" />
      </Button>
      {onAdd && <Button type="button" variant="secondary" size="touch" data-help="catalog.add" data-quick-action="add-product" onClick={onAdd}>
        <Plus aria-hidden="true" />{text(locale, "Add", "إضافة")}
      </Button>}
    </div>
    {help && <div className="flex flex-wrap gap-x-4">
      <Link to="../help?for=sold-out" relative="path" className={textLink}>{text(locale, "How to do this", "كيف أفعل هذا")}</Link>
      <ShowPage />
    </div>}
  </div>;
}

/** Letters people type one way or the other, and digits of both kinds, read the same. */
export const plainWords = (value: string) => plainDigits(value).toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "")
  .replace(/[أإآٱ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه").trim();

export const matches = (product: CatalogProduct, query: string): boolean => {
  const wanted = plainWords(query);
  return !wanted || [product.title.en, product.title.ar, product.productCode].some((value) => plainWords(value ?? "").includes(wanted));
};

type Props = {
  locale: Locale; products: CatalogProduct[]; categories: CatalogCategory[];
  /** Ids of products without the title the page needs. */
  untitled: ReadonlySet<string>;
  query: string; onQuery: (query: string) => void; tab: string; onTab: (tab: string) => void;
  row: (product: CatalogProduct, first: boolean) => ReactNode;
};

export function ProductList({ locale, products, categories, untitled, query, onQuery, tab, onTab, row }: Props) {
  const chosen = categories.some((category) => category.id === tab) ? tab : "all";
  const found = products.filter((product) => matches(product, query) && (chosen === "all" || product.categoryIds?.includes(chosen)));
  const faulty = (product: CatalogProduct) => !product.categoryIds?.length || untitled.has(product.id);
  const unseen = chosen === "all" ? found.filter(faulty) : [];
  const rest = chosen === "all" ? found.filter((product) => !faulty(product)) : found;
  const first = (unseen[0] ?? rest[0])?.id;

  if (!products.length) return <div data-help="catalog.empty"><EmptyState title={text(locale, "No products in this catalog", "لا توجد منتجات في هذا الكتالوج")} description={text(locale, "Press Add to add the first product.", "اضغط «إضافة» لإضافة أول منتج.")} /></div>;

  return <div data-help="catalog.list">
    <label className="relative block">
      <Search aria-hidden="true" className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
      <Input type="search" data-help="catalog.search" value={query} onChange={(event) => onQuery(event.target.value)}
        aria-label={text(locale, "Search products", "ابحث في المنتجات")} placeholder={text(locale, `Search ${products.length} products`, `ابحث في المنتجات (${products.length})`)}
        className="h-12 border-0 bg-muted ps-10 text-base" />
    </label>
    {categories.length > 0 && <div role="group" aria-label={text(locale, "Categories", "الفئات")} className="-mx-1 mt-2 flex gap-1 overflow-x-auto px-1 py-1">
      {[{ id: "all", name: text(locale, "All", "الكل") }, ...categories.map((category) => ({ id: category.id, name: category.title[locale] || category.title.en || category.title.ar || category.id }))].map((entry) =>
        <button key={entry.id} type="button" aria-pressed={chosen === entry.id} onClick={() => onTab(entry.id)}
          className={cn("min-h-11 shrink-0 rounded-lg px-4 text-sm font-medium outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/50 active:scale-[0.97]",
            chosen === entry.id ? "bg-foreground text-background" : "hover:bg-muted")}>{entry.name}</button>)}
    </div>}
    {unseen.length > 0 && <section className="mt-3" aria-label={text(locale, "Customers don’t see these", "العملاء لا يرون هذه")}>
      <h2 className="text-sm font-semibold text-destructive">{text(locale, "Customers don’t see these", "العملاء لا يرون هذه")}</h2>
      {unseen.map((product) => row(product, product.id === first))}
    </section>}
    {unseen.length > 0 && rest.length > 0 && <h2 className="mt-5 text-sm font-semibold">{text(locale, "On your menu", "في قائمتك")}</h2>}
    {rest.map((product) => row(product, product.id === first))}
    {!found.length && <div className="grid justify-items-center gap-2 py-8 text-center">
      <p className="text-sm text-muted-foreground">{query.trim() ? text(locale, "No product matches this search.", "لا يوجد منتج يطابق البحث.") : text(locale, "No products in this category.", "لا توجد منتجات في هذه الفئة.")}</p>
      <Button type="button" variant="outline" size="touch" onClick={() => { onQuery(""); onTab("all"); }}>{text(locale, "Show all products", "اعرض كل المنتجات")}</Button>
    </div>}
  </div>;
}

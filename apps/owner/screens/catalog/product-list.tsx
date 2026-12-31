// Owns the top of the Products page and the list under it: title with help and Add, the search box, the category tabs,
// the products customers cannot see, then the rest under their category headings, each with "Add here" and Edit, and
// "New category". "Add here" asks for a new item or one from the menu (add-from-menu.tsx). An item in several categories
// shows under each: the full row under the one it was put in first, a short row under the others. The rows are
// product-row.tsx.
import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { ChevronLeft, ChevronRight, CircleHelp, Plus, Search } from "lucide-react";
import { EmptyState } from "@/apps/shared/data-state";
import { Button } from "@/apps/shared/components/ui/button";
import { Input } from "@/apps/shared/components/ui/input";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/apps/shared/components/ui/dropdown-menu";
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

/** The category a product has its full row under: the one it was put in first, or none. */
export const headingOf = (product: CatalogProduct, categories: CatalogCategory[]): string => product.categoryIds?.find((id) => categories.some((category) => category.id === id)) ?? "";

type Props = {
  locale: Locale; products: CatalogProduct[]; categories: CatalogCategory[];
  onAddHere: (categoryId: string) => void; onFromMenu: (categoryId: string) => void; onEditCategory: (categoryId: string) => void; onNewCategory: () => void;
  /** Ids of products without the title the page needs. */
  untitled: ReadonlySet<string>;
  query: string; onQuery: (query: string) => void; tab: string; onTab: (tab: string) => void;
  /** `putIn`: the categories offered to a product that is in none. `alsoIn`: this is a short row, and the full one is under that category. */
  row: (product: CatalogProduct, first: boolean, putIn?: { id: string; name: string }[], alsoIn?: string) => ReactNode;
  /** What stands above the first category: "Sold out today" and "Menu times". */
  above?: ReactNode;
};

export function ProductList({ locale, products, categories, untitled, query, onQuery, tab, onTab, onAddHere, onFromMenu, onEditCategory, onNewCategory, row, above }: Props) {
  const chosen = categories.some((category) => category.id === tab) ? tab : "all";
  const searching = Boolean(query.trim());
  const found = products.filter((product) => matches(product, query) && (chosen === "all" || product.categoryIds?.includes(chosen)));
  const faulty = (product: CatalogProduct) => !product.categoryIds?.length || untitled.has(product.id);
  const unseen = chosen === "all" ? found.filter(faulty) : [];
  const rest = chosen === "all" ? found.filter((product) => !faulty(product)) : found;
  const groups = chosen === "all"
    ? categories.map((category) => ({ category, rows: rest.filter((product) => product.categoryIds?.includes(category.id)) })).filter((group) => !searching || group.rows.length)
    : categories.filter((category) => category.id === chosen).map((category) => ({ category, rows: rest }));
  // A chosen category shows every one of its items in full; under All each item has one full row.
  const full = (product: CatalogProduct, category: string) => chosen !== "all" || headingOf(product, categories) === category;
  const first = (unseen[0] ?? groups.flatMap((group) => group.rows.filter((product) => full(product, group.category.id)))[0] ?? rest[0])?.id;
  const nameOfCategory = (category: CatalogCategory) => category.title[locale] || category.title.en || category.title.ar || category.id;
  const nameOfId = (id: string) => nameOfCategory(categories.find((category) => category.id === id)!);
  const Next = locale === "ar" ? ChevronLeft : ChevronRight;
  const addHere = (category: CatalogCategory) => {
    const look = { type: "button", variant: "ghost", size: "touch", "data-help": "catalog.category.add-here", className: "font-semibold",
      "aria-label": text(locale, `Add a product to ${nameOfCategory(category)}`, `أضف منتجًا إلى ${nameOfCategory(category)}`) } as const;
    const label = <><Plus aria-hidden="true" />{text(locale, "Add here", "أضف هنا")}</>;
    // With nothing on the menu yet there is nothing to pick from.
    if (!products.length) return <Button {...look} onClick={() => onAddHere(category.id)}>{label}</Button>;
    return <DropdownMenu>
      <DropdownMenuTrigger render={<Button {...look} />}>{label}</DropdownMenuTrigger>
      <DropdownMenuContent align="end" dir={locale === "ar" ? "rtl" : "ltr"} className="w-52">
        <DropdownMenuItem className="min-h-11 justify-between text-sm font-medium" onClick={() => onAddHere(category.id)}>{text(locale, "New item", "منتج جديد")}<Next aria-hidden="true" /></DropdownMenuItem>
        <DropdownMenuItem className="min-h-11 justify-between text-sm font-medium" onClick={() => onFromMenu(category.id)}>{text(locale, "From your menu", "من قائمتك")}<Next aria-hidden="true" /></DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>;
  };

  const headings = groups.map(({ category, rows }) => <section key={category.id} aria-label={nameOfCategory(category)}>
    <div data-help="catalog.category.heading" data-help-item={category.id} className="mt-5 flex flex-wrap items-center gap-x-1">
      <h2 className="min-w-0 flex-1 basis-28 break-words text-base font-semibold">{nameOfCategory(category)} <span className="font-normal text-muted-foreground tabular-nums">· {rows.length}</span></h2>
      {addHere(category)}
      <Button type="button" variant="ghost" size="touch" data-help="catalog.category.edit" className="font-semibold" aria-label={text(locale, `Edit the category ${nameOfCategory(category)}`, `عدّل فئة ${nameOfCategory(category)}`)} onClick={() => onEditCategory(category.id)}>{text(locale, "Edit", "تعديل")}</Button>
    </div>
    {rows.map((product) => full(product, category.id) ? row(product, product.id === first) : row(product, false, undefined, nameOfId(headingOf(product, categories))))}
    {chosen === "all" && products.length > 0 && !products.some((product) => product.categoryIds?.includes(category.id)) && <p className="py-3 text-sm text-muted-foreground">{text(locale, "No items yet. Press “Add here”.", "لا توجد منتجات بعد. اضغط «أضف هنا».")}</p>}
  </section>);
  const newCategory = !searching && <Button type="button" variant="outline" data-help="catalog.category.add" data-quick-action="add-category" className="mt-4 min-h-11 w-full border-dashed font-semibold" onClick={onNewCategory}>
    <Plus aria-hidden="true" />{text(locale, "New category", "فئة جديدة")}</Button>;

  if (!products.length) return <div data-help="catalog.categories">
    <div data-help="catalog.empty"><EmptyState title={text(locale, "No products in this catalog", "لا توجد منتجات في هذا الكتالوج")} description={text(locale, "Press Add to add the first product.", "اضغط «إضافة» لإضافة أول منتج.")} /></div>
    {above}{headings}{newCategory}
  </div>;

  return <div data-help="catalog.list">
    {/* Read by the lessons that need a category to work on. */}
    {!categories.length && <span className="sr-only" data-help="catalog.category.none">{text(locale, "There are no categories yet.", "لا توجد فئات بعد.")}</span>}
    {categories.length === 1 && <span className="sr-only" data-help="catalog.category.alone">{text(locale, "There is one category.", "توجد فئة واحدة.")}</span>}
    <label className="relative block">
      <Search aria-hidden="true" className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
      <Input type="search" data-help="catalog.search" value={query} onChange={(event) => onQuery(event.target.value)}
        aria-label={text(locale, "Search products", "ابحث في المنتجات")} placeholder={text(locale, `Search ${products.length} products`, `ابحث في المنتجات (${products.length})`)}
        className="h-12 border-0 bg-muted ps-10 text-base" />
    </label>
    {categories.length > 0 && <div role="group" aria-label={text(locale, "Categories", "الفئات")} className="-mx-1 mt-2 flex gap-1 overflow-x-auto px-1 py-1">
      {[{ id: "all", name: text(locale, "All", "الكل") }, ...categories.map((category) => ({ id: category.id, name: nameOfCategory(category) }))].map((entry) =>
        <button key={entry.id} type="button" aria-pressed={chosen === entry.id} onClick={() => onTab(entry.id)}
          className={cn("min-h-11 shrink-0 rounded-lg px-4 text-sm font-medium outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/50 active:scale-[0.97]",
            chosen === entry.id ? "bg-foreground text-background" : "hover:bg-muted")}>{entry.name}</button>)}
    </div>}
    {above}
    {unseen.length > 0 && <section className="mt-3" aria-label={text(locale, "Customers don’t see these", "العملاء لا يرون هذه")}>
      <h2 className="text-sm font-semibold">{text(locale, "Customers don’t see these", "العملاء لا يرون هذه")}</h2>
      {unseen.map((product) => row(product, product.id === first, product.categoryIds?.length ? undefined : categories.map((category) => ({ id: category.id, name: nameOfCategory(category) }))))}
    </section>}
    <div data-help="catalog.categories">{headings}{newCategory}</div>
    {!found.length && (searching || !groups.length) && <div className="grid justify-items-center gap-2 py-8 text-center">
      <p className="text-sm text-muted-foreground">{searching ? text(locale, "No product matches this search.", "لا يوجد منتج يطابق البحث.") : text(locale, "No products in this category.", "لا توجد منتجات في هذه الفئة.")}</p>
      <Button type="button" variant="outline" size="touch" onClick={() => { onQuery(""); onTab("all"); }}>{text(locale, "Show all products", "اعرض كل المنتجات")}</Button>
    </div>}
  </div>;
}

// Owns the add-product form. The values and their saving belong to index.tsx, which keeps them while the form is closed.
import type { FormEvent } from "react";
import { Button } from "@/apps/shared/components/ui/button";
import { Input } from "@/apps/shared/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/apps/shared/components/ui/select";
import { plainDigits, priceProblem } from "@/apps/owner/number-text";
import { Frame } from "../../ui";
import type { CatalogCategory, Locale } from "./catalog-model";

export type NewProduct = { code: string; titleEn: string; titleAr: string; price: string; categoryId: string };
export const NO_NEW_PRODUCT: NewProduct = { code: "", titleEn: "", titleAr: "", price: "", categoryId: "" };
const text = (locale: Locale, en: string, ar: string) => locale === "en" ? en : ar;

export function AddProductForm({ locale, value, categories, saving, state, onChange, onSubmit }: {
  locale: Locale; value: NewProduct; categories: CatalogCategory[]; saving: boolean; state: string;
  onChange: (next: NewProduct) => void; onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  const problem = priceProblem(value.price, locale);
  return <Frame title={text(locale, "Add product", "إضافة منتج")}>
    <form aria-label={text(locale, "Add product", "إضافة منتج")} data-help="catalog.add-product" className="grid gap-3 sm:grid-cols-2" onSubmit={onSubmit}>
      <label className="grid gap-1 text-sm">{text(locale, "Product code", "رمز المنتج")}<Input data-help="catalog.add-product.code" required maxLength={80} value={value.code} onChange={(event) => onChange({ ...value, code: event.target.value })} /></label>
      <label className="grid gap-1 text-sm">{text(locale, "Price (optional)", "السعر (اختياري)")}<Input data-help="catalog.add-product.price" inputMode="decimal" value={value.price} aria-invalid={Boolean(problem)} onChange={(event) => onChange({ ...value, price: plainDigits(event.target.value) })} />{problem && <span className="text-destructive">{problem}</span>}</label>
      <label className="grid gap-1 text-sm">{text(locale, "English title", "العنوان بالإنجليزية")}<Input data-help="catalog.add-product.en" required maxLength={200} value={value.titleEn} onChange={(event) => onChange({ ...value, titleEn: event.target.value })} /></label>
      <label className="grid gap-1 text-sm">{text(locale, "Arabic title", "العنوان بالعربية")}<Input data-help="catalog.add-product.ar" required maxLength={200} dir="rtl" value={value.titleAr} onChange={(event) => onChange({ ...value, titleAr: event.target.value })} /></label>
      {categories.length ? <label className="grid gap-1 text-sm sm:col-span-2">{text(locale, "Category", "الفئة")}
        <Select items={Object.fromEntries(categories.map((category) => [category.id, category.title[locale] || category.title.en || category.id]))} value={categories.some((category) => category.id === value.categoryId) ? value.categoryId : categories[0]!.id} onValueChange={(next) => onChange({ ...value, categoryId: next ?? "" })}>
          <SelectTrigger aria-label={text(locale, "Category", "الفئة")} className="w-full"><SelectValue /></SelectTrigger>
          <SelectContent>{categories.map((category) => <SelectItem key={category.id} value={category.id}>{category.title[locale] || category.title.en || category.id}</SelectItem>)}</SelectContent>
        </Select>
      </label> : <p role="note" data-help="catalog.add-product.no-category" className="text-sm text-muted-foreground sm:col-span-2">{text(locale, "Customers only see products that are in a category. Add one first, at the bottom of Products.", "العملاء يرون المنتجات الموجودة داخل فئة فقط. أضف فئة أولًا، في أسفل «المنتجات».")}</p>}
      <Button type="submit" size="touch-lg" data-help="catalog.add-product.save" data-help-state={state} disabled={saving} className="sm:col-span-2">{saving ? text(locale, "Adding…", "جارٍ الإضافة…") : text(locale, "Add product", "إضافة منتج")}</Button>
    </form>
  </Frame>;
}

// Owns bilingual catalog category editing, chip photos (../live-editor/editors/category-photo-field.tsx), ordering, and product-reference protection.
import { useState, useSyncExternalStore } from "react";
import { Button } from "@/apps/shared/components/ui/button";
import { Input } from "@/apps/shared/components/ui/input";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/apps/shared/components/ui/alert-dialog";
import { CategoryPhotoField } from "../live-editor/editors/category-photo-field";
import type { CatalogCategory, CatalogProduct, Locale } from "./catalog-model";
import { subscribeUploads, uploadsInFlight } from "../live-editor/fresh-uploads";

type Props = { businessId: string; pageId: string; categories: CatalogCategory[]; products: CatalogProduct[]; locale: Locale; saving: boolean; onChange: (categories: CatalogCategory[]) => void; onSave: () => void | Promise<boolean>;
  /** A name is typed for a category that is not added yet. */
  onPending?: (typed: boolean) => void };
const text = (locale: Locale, en: string, ar: string) => locale === "en" ? en : ar;
export const categorySaveBlocked = (saving: boolean, uploads: number): boolean => saving || uploads > 0;

export function CategoriesPanel({ businessId, pageId, categories, products, locale, saving, onChange, onSave, onPending }: Props) {
  const [name, setName] = useState({ en: "", ar: "" });
  const [deleting, setDeleting] = useState<CatalogCategory | null>(null);
  const [blocked, setBlocked] = useState("");
  // For the lessons: what the last press of "Save categories" did.
  const [saved, setSaved] = useState<"idle" | "saving" | "saved" | "failed">("idle");
  const uploadCount = useSyncExternalStore(subscribeUploads, uploadsInFlight, () => 0);
  const uploading = uploadCount > 0;
  const typeName = (next: { en: string; ar: string }) => { setName(next); onPending?.(Boolean(next.en.trim() || next.ar.trim())); };
  function replace(index: number, patch: Partial<CatalogCategory["title"]>) {
    onChange(categories.map((category, position) => position === index ? { ...category, title: { ...category.title, ...patch } } : category));
  }
  function move(index: number, offset: -1 | 1) {
    const target = index + offset;
    if (target < 0 || target >= categories.length) return;
    const next = [...categories]; [next[index], next[target]] = [next[target]!, next[index]!]; onChange(next);
  }
  function remove(category: CatalogCategory) {
    if (products.some((product) => product.categoryIds?.includes(category.id))) {
      setBlocked(text(locale, "Products use this category. Reassign them before deleting it.", "تستخدم منتجات هذه الفئة. أعد تعيينها قبل حذفها."));
      return;
    }
    setDeleting(category);
  }
  return <section data-help="catalog.categories" className="grid gap-3 rounded-md border p-3" aria-label={text(locale, "Categories", "الفئات")}>
    <h2 className="font-medium">{text(locale, "Categories", "الفئات")}</h2>
    {blocked && <p role="status" className="text-sm text-destructive">{blocked}</p>}
    {categories.map((category, index) => <div key={category.id} data-help="catalog.category" data-help-item={category.id} className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
      <label className="grid gap-1 text-sm">{text(locale, "English category name", "اسم الفئة بالإنجليزية")}<Input value={category.title.en} onChange={(event) => replace(index, { en: event.target.value })} /></label>
      <label className="grid gap-1 text-sm">{text(locale, "Arabic category name", "اسم الفئة بالعربية")}<Input dir="rtl" value={category.title.ar} onChange={(event) => replace(index, { ar: event.target.value })} /></label>
      <div className="flex items-end gap-1"><Button type="button" variant="outline" aria-label={locale === "ar" ? "تحريك لأعلى" : "Move up"} disabled={index === 0 || saving} onClick={() => move(index, -1)}>{text(locale, "Up", "لأعلى")}</Button><Button type="button" variant="outline" aria-label={locale === "ar" ? "تحريك لأسفل" : "Move down"} disabled={index === categories.length - 1 || saving} onClick={() => move(index, 1)}>{text(locale, "Down", "لأسفل")}</Button><Button type="button" variant="destructive" disabled={saving} onClick={() => remove(category)}>{text(locale, "Delete", "حذف")}</Button></div>
      <CategoryPhotoField ctx={{ businessId, pageId, locale }} category={category} onChange={(next) => onChange(categories.map((entry) => entry.id === next.id ? next : entry))} />
    </div>)}
    <div className="grid gap-3" data-help="catalog.category.add">
    <div className="grid gap-2 sm:grid-cols-2" data-quick-action="add-category">
      <label className="grid gap-1 text-sm">{text(locale, "English category name", "اسم الفئة بالإنجليزية")}<Input data-help="catalog.category.new.en" value={name.en} onChange={(event) => typeName({ ...name, en: event.target.value })} /></label>
      <label className="grid gap-1 text-sm">{text(locale, "Arabic category name", "اسم الفئة بالعربية")}<Input data-help="catalog.category.new.ar" dir="rtl" value={name.ar} onChange={(event) => typeName({ ...name, ar: event.target.value })} /></label>
    </div>
    {uploading && <p role="status" className="text-sm text-muted-foreground">{text(locale, "Wait for the photo to finish uploading before saving.", "انتظر حتى ينتهي رفع الصورة قبل الحفظ.")}</p>}
    <div className="flex gap-2"><Button type="button" variant="outline" data-help="catalog.category.new.add" disabled={categorySaveBlocked(saving, uploadCount) || !name.en.trim() || !name.ar.trim()} onClick={() => { onChange([...categories, { id: crypto.randomUUID(), title: { en: name.en.trim(), ar: name.ar.trim() } }]); typeName({ en: "", ar: "" }); }}>{text(locale, "Add category", "إضافة فئة")}</Button><Button type="button" data-help="catalog.categories.save" data-help-state={saved} disabled={categorySaveBlocked(saving, uploadCount)} onClick={() => {
      const answer = onSave();
      if (!answer) return;
      setSaved("saving");
      void answer.then((ok) => setSaved(ok ? "saved" : "failed"));
    }}>{text(locale, "Save categories", "حفظ الفئات")}</Button></div>
    </div>
    <AlertDialog open={Boolean(deleting)} onOpenChange={(open) => { if (!open) setDeleting(null); }}>
      <AlertDialogContent><AlertDialogHeader><AlertDialogTitle>{text(locale, "Delete category?", "حذف الفئة؟")}</AlertDialogTitle><AlertDialogDescription>{deleting?.title[locale]}</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter data-help="catalog.category.delete.dialog"><AlertDialogCancel>{text(locale, "Cancel", "إلغاء")}</AlertDialogCancel><AlertDialogAction variant="destructive" data-help="catalog.category.delete.yes" onClick={() => { if (deleting) onChange(categories.filter((category) => category.id !== deleting.id)); setDeleting(null); }}>{text(locale, "Delete", "حذف")}</AlertDialogAction></AlertDialogFooter></AlertDialogContent>
    </AlertDialog>
  </section>;
}

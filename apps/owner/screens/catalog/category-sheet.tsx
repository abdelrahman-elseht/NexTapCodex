// Owns the window behind a category heading's Edit, and "+ New category": both names, the chip photo
// (../live-editor/editors/category-photo-field.tsx), its place among the categories, and deleting it, which first moves
// its items elsewhere. It saves at once through the page's draft save.
import { useEffect, useState, useSyncExternalStore } from "react";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/apps/shared/components/ui/alert-dialog";
import { Button } from "@/apps/shared/components/ui/button";
import { Input } from "@/apps/shared/components/ui/input";
import { cn } from "@/apps/shared/utils";
import { arCount } from "@/apps/shared/plural";
import { CategoryPhotoField } from "../live-editor/editors/category-photo-field";
import { subscribeUploads, uploadsInFlight } from "../live-editor/fresh-uploads";
import type { CatalogCategory, CatalogProduct, Locale } from "./catalog-model";
import { BottomSheet, DiscardQuestion, SheetFrame, useFocusWrong } from "./sheet-parts";

const text = (locale: Locale, en: string, ar: string) => locale === "en" ? en : ar;
export const categorySaveBlocked = (saving: boolean, uploads: number): boolean => saving || uploads > 0;

/** The items of a deleted category go to another one; an item already there is not listed twice. */
export const moveItems = (products: CatalogProduct[], from: string, to: string): CatalogProduct[] => products.map((product) => !product.categoryIds?.includes(from) ? product
  : { ...product, categoryIds: [...new Set(product.categoryIds.map((id) => id === from ? to : id))] });

type Props = {
  businessId: string; pageId: string; locale: Locale; pageLanguage: Locale | undefined;
  categories: CatalogCategory[]; products: CatalogProduct[];
  /** Null: a new category. */
  category: CatalogCategory | null;
  saving: boolean;
  /** Saves the draft with these categories (and products, when items moved). `done` is said once it is saved, in the
   *  app's language of that moment. Answers why it could not, or null. */
  onSave: (categories: CatalogCategory[], products: CatalogProduct[], done?: Record<Locale, string>) => Promise<string | null>;
  onClose: () => void;
  onDirty?: ((dirty: boolean) => void) | undefined;
};

/** Written out so the guard test finds the markers a lesson names. */
const NAME_BOX = { en: { help: "catalog.category.new.en" }, ar: { help: "catalog.category.new.ar" } };

export function CategorySheet({ businessId, pageId, locale, pageLanguage, categories, products, category, saving, onSave, onClose, onDirty }: Props) {
  const language = pageLanguage ?? locale;
  const [value, setValue] = useState<CatalogCategory>(() => category ?? { id: crypto.randomUUID(), title: { en: "", ar: "" } });
  const from = category ? categories.findIndex((entry) => entry.id === category.id) : categories.length;
  const [at, setAt] = useState(from);
  const [error, setError] = useState("");
  // Counts the presses that found no name in the page's language: the box is marked and takes the cursor.
  const [unnamed, setUnnamed] = useState(0);
  const boxes = useFocusWrong(unnamed);
  const [asking, setAsking] = useState(false);
  const [moving, setMoving] = useState(false);
  const [target, setTarget] = useState("");
  const [leaving, setLeaving] = useState(false);
  const uploads = useSyncExternalStore(subscribeUploads, uploadsInFlight, () => 0);
  const dirty = at !== from || (value.title.en ?? "") !== (category?.title.en ?? "") || (value.title.ar ?? "") !== (category?.title.ar ?? "") || (value.imageAssetId ?? null) !== (category?.imageAssetId ?? null);
  useEffect(() => { onDirty?.(dirty); }, [dirty]);
  useEffect(() => () => onDirty?.(false), []);

  const others = categories.filter((entry) => entry.id !== value.id);
  const items = products.filter((product) => product.categoryIds?.includes(value.id));
  const nameOfCategory = (entry: CatalogCategory, said: Locale = locale) => entry.title[said] || entry.title.en || entry.title.ar || entry.id;
  const close = () => { if (dirty) setLeaving(true); else onClose(); };
  const count = category ? categories.length : categories.length + 1;

  /** The line after a delete: what was deleted and, when it had items, where they are now. */
  function deleted(into?: CatalogCategory): Record<Locale, string> {
    const en = nameOfCategory(category!, "en"), ar = nameOfCategory(category!, "ar");
    if (!into) return { en: `“${en}” deleted.`, ar: `تم حذف «${ar}».` };
    const one = items.length === 1;
    return { en: `“${en}” deleted. Its ${one ? "1 item is" : `${items.length} items are`} now in ${nameOfCategory(into, "en")}.`,
      ar: `تم حذف «${ar}». ${one ? "منتجها الآن" : "منتجاتها الآن"} في «${nameOfCategory(into, "ar")}» (${arCount(items.length, ["منتج واحد", "منتجان", "منتجات", "منتج"])}).` };
  }

  async function commit(next: CatalogCategory[], nextProducts: CatalogProduct[], done?: Record<Locale, string>) {
    setError("");
    const why = await onSave(next, nextProducts, done);
    if (why === null) onClose(); else setError(why);
  }

  function save() {
    const title = { en: value.title.en?.trim() ?? "", ar: value.title.ar?.trim() ?? "" };
    if (!(pageLanguage ? title[pageLanguage] : title.en || title.ar)) {
      setError(language === "en" ? text(locale, "Name it in English.", "اكتب الاسم بالإنجليزية.") : text(locale, "Name it in Arabic.", "اكتب الاسم بالعربية.")); setUnnamed((count) => count + 1); return;
    }
    const next = [...others]; next.splice(at, 0, { ...value, title });
    void commit(next, products);
  }

  return <BottomSheet locale={locale} onClose={close}>
    <SheetFrame locale={locale} title={category ? nameOfCategory(category) : text(locale, "New category", "فئة جديدة")} onClose={close} help="catalog.category.sheet"
      footer={<>
        {error && <p id="category-problem" role="alert" className="text-sm text-destructive">{error}</p>}
        {uploads > 0 && <p role="status" className="text-sm text-muted-foreground">{text(locale, "Wait for the photo to finish uploading.", "انتظر حتى ينتهي رفع الصورة.")}</p>}
        <Button type="button" size="touch-lg" data-help="catalog.categories.save" className="w-full text-base font-semibold" disabled={categorySaveBlocked(saving, uploads)} onClick={save}>{saving ? text(locale, "Saving…", "جارٍ الحفظ…") : text(locale, "Save category", "احفظ الفئة")}</Button>
      </>}>
      <div data-help="catalog.category" data-help-item={value.id} className="grid gap-4">
        <div ref={boxes} data-help="catalog.category.names" className="grid gap-3">
          {([language, language === "en" ? "ar" : "en"] as const).map((lang) => <label key={lang} className="grid gap-1 text-sm font-medium">
            {lang === "en" ? text(locale, "Name in English", "الاسم بالإنجليزية") : text(locale, "Name in Arabic", "الاسم بالعربية")}
            <Input dir={lang === "ar" ? "rtl" : "ltr"} lang={lang} data-help={NAME_BOX[lang].help} maxLength={200} value={value.title[lang] ?? ""} className="h-11" placeholder={lang === "en" ? "In English, like Coffee" : "بالعربية، مثل القهوة"}
              {...(unnamed && lang === language ? { "aria-invalid": true, "aria-describedby": "category-problem" } : {})}
              onChange={(event) => { setError(""); setUnnamed(0); setValue({ ...value, title: { ...value.title, [lang]: event.target.value } }); }} />
          </label>)}
        </div>
        <CategoryPhotoField ctx={{ businessId, pageId, locale }} category={value} onChange={setValue} />
        {count > 1 && <div data-help="catalog.category.place" className="grid gap-1.5">
          <span className="text-sm font-medium">{text(locale, `Place: ${at + 1} of ${count}`, `الترتيب: ${at + 1} من ${count}`)}</span>
          <div className="grid grid-cols-2 gap-2">
            <Button type="button" variant="outline" size="touch" aria-label={text(locale, "Move up", "تحريك لأعلى")} disabled={at === 0} onClick={() => setAt(at - 1)}>{text(locale, "Up", "لأعلى")}</Button>
            <Button type="button" variant="outline" size="touch" aria-label={text(locale, "Move down", "تحريك لأسفل")} disabled={at >= count - 1} onClick={() => setAt(at + 1)}>{text(locale, "Down", "لأسفل")}</Button>
          </div>
        </div>}
        {category && !moving && <Button type="button" variant="ghost" size="touch" data-help="catalog.category.delete" className="justify-self-start text-destructive hover:text-destructive" disabled={saving}
          onClick={() => { if (items.length) setMoving(true); else setAsking(true); }}>{text(locale, "Delete category", "احذف الفئة")}</Button>}
        {moving && <div data-help="catalog.category.delete.dialog" className="grid gap-2 border-t pt-3">
          <p className="text-sm font-medium">{text(locale, `${items.length === 1 ? "1 item is" : `${items.length} items are`} in this category.`, `${arCount(items.length, ["منتج واحد", "منتجين", "منتجات", "منتج"])} في هذه الفئة.`)}</p>
          {others.length ? <>
            <p className="text-sm text-muted-foreground">{text(locale, "Move them to:", "انقلها إلى:")}</p>
            <div role="radiogroup" aria-label={text(locale, "Move the items to", "انقل المنتجات إلى")} className="flex flex-wrap gap-2">
              {others.map((entry) => <button key={entry.id} type="button" role="radio" aria-checked={target === entry.id} onClick={() => setTarget(entry.id)}
                className={cn("min-h-11 rounded-lg border px-4 text-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50", target === entry.id ? "border-foreground bg-foreground text-background" : "hover:bg-muted")}>{nameOfCategory(entry)}</button>)}
            </div>
          </> : <p data-help="catalog.category.delete.nowhere" className="text-sm text-muted-foreground">{text(locale, "Add another category first, to move them to. Then delete this one.", "أضف فئة أخرى أولًا لتنقلها إليها، ثم احذف هذه.")}</p>}
          <div className="flex gap-2">
            <Button type="button" variant="secondary" size="touch" onClick={() => { setMoving(false); setTarget(""); }}>{text(locale, "Cancel", "إلغاء")}</Button>
            {others.length > 0 && <Button type="button" variant="destructive" size="touch" data-help="catalog.category.delete.yes" disabled={!target || saving}
              onClick={() => void commit(others, moveItems(products, value.id, target), deleted(others.find((entry) => entry.id === target)))}>{text(locale, "Move and delete", "انقل واحذف")}</Button>}
          </div>
        </div>}
      </div>
    </SheetFrame>
    <AlertDialog open={asking} onOpenChange={setAsking}>
      <AlertDialogContent dir={locale === "ar" ? "rtl" : "ltr"}><AlertDialogHeader><AlertDialogTitle>{text(locale, "Delete category?", "حذف الفئة؟")}</AlertDialogTitle><AlertDialogDescription>{category && nameOfCategory(category)}</AlertDialogDescription></AlertDialogHeader>
        <AlertDialogFooter data-help="catalog.category.delete.dialog"><AlertDialogCancel>{text(locale, "Cancel", "إلغاء")}</AlertDialogCancel><AlertDialogAction variant="destructive" data-help="catalog.category.delete.yes" onClick={() => { setAsking(false); void commit(others, products, deleted()); }}>{text(locale, "Delete", "حذف")}</AlertDialogAction></AlertDialogFooter></AlertDialogContent>
    </AlertDialog>
    <DiscardQuestion locale={locale} open={leaving} onKeep={() => setLeaving(false)} onDiscard={onClose} />
  </BottomSheet>;
}

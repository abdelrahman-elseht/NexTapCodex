// Owns the short window for a new product: photo, both names, price, category (or a new one) and its choices, then "Add
// and next" or "Add and close". The values and their saving belong to index.tsx, which keeps them while it is closed.
import { useRef, useState, useSyncExternalStore } from "react";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { Input } from "@/apps/shared/components/ui/input";
import { cn } from "@/apps/shared/utils";
import { plainBox, priceProblem } from "@/apps/owner/number-text";
import { TourButton } from "../../ui";
import { PhotoPicker } from "../live-editor/editors/photo-picker";
import { subscribeUploads, uploadsInFlight } from "../live-editor/fresh-uploads";
import type { CatalogCategory, CatalogOption, CatalogProduct, Locale } from "./catalog-model";
import { groupSummary, orderLimit } from "./option-model";
import { OptionFlow } from "./option-flow";
import { addButton, BottomSheet, SheetFrame, useFocusWrong } from "./sheet-parts";

/** `newCategory`: names typed under "+ New", made with the product. */
export type NewProduct = {
  titleEn: string; titleAr: string; price: string; categoryId: string;
  imageAssetId?: string | null; imageContentType?: "image/avif" | "image/webp" | null;
  options: CatalogOption[]; newCategory: { en: string; ar: string } | null;
};
export const NO_NEW_PRODUCT: NewProduct = { titleEn: "", titleAr: "", price: "", categoryId: "", options: [], newCategory: null };
/** Something is typed that leaving would lose; the chosen category alone is nothing. */
export const newProductTyped = (value: NewProduct): boolean => Boolean(value.titleEn.trim() || value.titleAr.trim() || value.price.trim() || value.imageAssetId || value.options.length || value.newCategory?.en.trim() || value.newCategory?.ar.trim());

const text = (locale: Locale, en: string, ar: string) => locale === "en" ? en : ar;

type Props = {
  businessId: string; pageId: string; locale: Locale; pageLanguage: Locale | undefined; currency: string;
  value: NewProduct; categories: CatalogCategory[]; products: CatalogProduct[]; saving: boolean; state: string;
  /** What the last press did: added, or why not. */
  message: string; problem: boolean;
  /** The name the last press found missing: its box is marked and takes the cursor. A new object for each press. */
  wrong?: { box?: "name" | "category" } | undefined;
  onChange: (next: NewProduct) => void; onAdd: (close: boolean) => void; onClose: () => void;
  onDirty?: ((dirty: boolean) => void) | undefined;
};

/** Written out so the guard test finds the markers a lesson names. */
const NAME_BOX = { en: { help: "catalog.add-product.en" }, ar: { help: "catalog.add-product.ar" } };

export function AddProductWindow({ businessId, pageId, locale, pageLanguage, currency, value, categories, products, saving, state, message, problem, wrong, onChange, onAdd, onClose, onDirty }: Props) {
  const language = pageLanguage ?? locale;
  const [flow, setFlow] = useState<{ groupId?: string } | null>(null);
  const uploads = useSyncExternalStore(subscribeUploads, uploadsInFlight, () => 0);
  // The photo picker reports late, from the values it was first given.
  const latest = useRef(value);
  latest.current = value;
  const set = (patch: Partial<NewProduct>) => onChange({ ...latest.current, ...patch });
  const priceError = priceProblem(value.price, locale);
  const chosen = value.newCategory ? null : categories.find((category) => category.id === value.categoryId)?.id ?? categories[0]?.id ?? null;
  const name = (language === "ar" ? value.titleAr || value.titleEn : value.titleEn || value.titleAr).trim();
  const limit = orderLimit(value.options, locale);
  const Next = locale === "ar" ? ChevronLeft : ChevronRight;
  const busy = saving || uploads > 0;
  const boxes = useFocusWrong(wrong?.box ? wrong : null);
  const marked = (box: "name" | "category", lang: Locale) => wrong?.box === box && lang === language ? { "aria-invalid": true, "aria-describedby": "add-product-message" } : {};
  const nameBox = (lang: Locale) => <Input key={lang} dir={lang === "ar" ? "rtl" : "ltr"} data-help={NAME_BOX[lang].help} maxLength={200} value={lang === "en" ? value.titleEn : value.titleAr} className="h-11"
    aria-label={lang === "en" ? text(locale, "English title", "العنوان بالإنجليزية") : text(locale, "Arabic title", "العنوان بالعربية")} placeholder={lang === "en" ? "Name in English" : "الاسم بالعربية"}
    {...marked("name", lang)} onChange={(event) => set(lang === "en" ? { titleEn: event.target.value } : { titleAr: event.target.value })} />;
  const chip = (on: boolean) => cn("min-h-11 rounded-lg border px-4 text-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50", on ? "border-foreground bg-foreground text-background" : "hover:bg-muted");

  return <BottomSheet locale={locale} onClose={onClose}>
    <SheetFrame locale={locale} title={text(locale, "New product", "منتج جديد")} onClose={onClose} help="catalog.add-product" tour={<TourButton sub="catalog-add-product" />}
      footer={<>
        {uploads > 0 && <p role="status" className="text-sm text-muted-foreground">{text(locale, "Wait for the photo to finish uploading.", "انتظر حتى ينتهي رفع الصورة.")}</p>}
        {message && <p id="add-product-message" role="status" data-help="catalog.add-product.message" className={cn("text-center text-sm", problem ? "text-destructive" : "text-muted-foreground")}>{message}</p>}
        <Button type="button" size="touch-lg" data-help="catalog.add-product.next" className="w-full text-base font-semibold" disabled={busy} onClick={() => onAdd(false)}>{saving ? text(locale, "Adding…", "جارٍ الإضافة…") : text(locale, "Add and next", "إضافة والتالي")}</Button>
        <Button type="button" variant="ghost" size="touch" data-help="catalog.add-product.save" data-help-state={state} className="w-full font-semibold" disabled={busy} onClick={() => onAdd(true)}>{text(locale, "Add and close", "إضافة وإغلاق")}</Button>
      </>}>
      <div ref={boxes} className="contents">
      <PhotoPicker ctx={{ businessId, pageId, locale }} slot="catalog" look="tile" removable label={text(locale, "Photo", "الصورة")} alt={name}
        image={value.imageAssetId ? { src: "", alt: name, mediaAssetId: value.imageAssetId, ...(value.imageContentType ? { mediaContentType: value.imageContentType } : {}) } : null}
        onChange={(next) => set({ imageAssetId: next.mediaAssetId ?? null, imageContentType: next.mediaContentType ?? null })}
        beside={<div data-help="catalog.add-product.names" className="grid gap-2">{nameBox(language)}{nameBox(language === "en" ? "ar" : "en")}</div>} />
      <label className="grid gap-1 text-sm font-medium">{text(locale, "Price (optional)", "السعر (اختياري)")}
        <span className="flex items-center gap-2">
          <Input data-help="catalog.add-product.price" inputMode="decimal" autoComplete="off" value={value.price} aria-invalid={Boolean(priceError)} className="h-11 tabular-nums" onChange={(event) => set({ price: plainBox(event.target) })} />
          <span className="font-normal text-muted-foreground">{currency}</span>
        </span>
        {priceError && <span className="font-normal text-destructive">{priceError}</span>}
      </label>
      <div className="grid gap-1.5" data-help="catalog.add-product.category">
        <span className="text-sm font-medium">{text(locale, "Category", "الفئة")}</span>
        {!categories.length && !value.newCategory && <p role="note" data-help="catalog.add-product.no-category" className="text-sm text-muted-foreground">{text(locale, "Customers only see products that are in a category. Add one with “+ New”.", "العملاء يرون المنتجات الموجودة داخل فئة فقط. أضف فئة من «+ جديدة».")}</p>}
        <div className="flex flex-wrap gap-2">
          {categories.map((category) => <button key={category.id} type="button" aria-pressed={chosen === category.id} className={chip(chosen === category.id)} onClick={() => set({ categoryId: category.id, newCategory: null })}>{category.title[locale] || category.title.en || category.title.ar || category.id}</button>)}
          <button type="button" data-help="catalog.add-product.new-category" aria-pressed={Boolean(value.newCategory)} className={cn(chip(Boolean(value.newCategory)), !value.newCategory && "border-dashed")} onClick={() => set({ newCategory: value.newCategory ? null : { en: "", ar: "" } })}>{text(locale, "+ New", "+ جديدة")}</button>
        </div>
        {value.newCategory && ([language, language === "en" ? "ar" : "en"] as const).map((lang) => <Input key={lang} dir={lang === "ar" ? "rtl" : "ltr"} maxLength={200} value={value.newCategory![lang]} className="h-11"
          aria-label={lang === "en" ? text(locale, "English category name", "اسم الفئة بالإنجليزية") : text(locale, "Arabic category name", "اسم الفئة بالعربية")} placeholder={lang === "en" ? "New category in English" : "الفئة الجديدة بالعربية"}
          {...marked("category", lang)} onChange={(event) => set({ newCategory: { ...value.newCategory!, [lang]: event.target.value } })} />)}
      </div>
      <div className="grid">
        {value.options.map((option) => {
          const groupName = option.title[locale] || option.title.en || option.title.ar;
          return <div key={option.id} data-help="catalog.add-product.group" className="flex items-center gap-2 border-b py-2">
            <span className="grid min-w-0 flex-1"><span dir="auto" className="break-words text-sm font-semibold">{groupName}</span><span className="text-xs text-muted-foreground">{groupSummary(option, products, locale)}</span></span>
            <Button type="button" variant="ghost" size="touch" className="shrink-0 font-semibold" aria-label={text(locale, `Edit ${groupName}`, `عدّل ${groupName}`)} onClick={() => setFlow({ groupId: option.id })}>{text(locale, "Edit", "تعديل")}<Next aria-hidden="true" /></Button>
          </div>;
        })}
        {(limit.blocked || limit.warning) && <p role="status" className={cn("pt-2 text-sm", limit.blocked ? "text-destructive" : "text-muted-foreground")}>{limit.blocked ?? limit.warning}</p>}
        <Button type="button" variant="outline" data-help="catalog.add-product.options" className={cn(addButton, "mt-3 h-auto whitespace-normal py-2")} onClick={() => setFlow({})}><Plus aria-hidden="true" />{text(locale, "Add options, extras or items", "أضف خيارات أو إضافات أو منتجات")}</Button>
      </div>
      </div>
    </SheetFrame>
    {flow && <OptionFlow tour businessId={businessId} pageId={pageId} locale={locale} pageLanguage={pageLanguage} currency={currency} itemId="" itemName={name} products={products}
      options={value.options} groupId={flow.groupId} onChange={(options) => set({ options })} onClose={() => setFlow(null)} onDirty={onDirty} />}
  </BottomSheet>;
}

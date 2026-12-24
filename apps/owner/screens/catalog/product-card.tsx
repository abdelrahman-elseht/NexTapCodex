// Owns one expandable catalog product editor and emits immutable draft updates.
import { useEffect, useRef, useState } from "react";
import { Badge } from "@/apps/shared/components/ui/badge";
import { Button } from "@/apps/shared/components/ui/button";
import { Checkbox } from "@/apps/shared/components/ui/checkbox";
import { Input } from "@/apps/shared/components/ui/input";
import { Textarea } from "@/apps/shared/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/apps/shared/components/ui/select";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/apps/shared/components/ui/alert-dialog";
import { parseCatalogPriceMinor, type CatalogCategory, type CatalogProduct, type CustomField, type Locale, type OptionGroup } from "./catalog-model";
import { ProductAdvanced } from "./product-advanced";
import { SoldOutSwitch, isSoldOutNow } from "../live-editor/editors/sold-out-switch";
import { plainDigits, readDecimal } from "@/apps/owner/number-text";
import { NumberInput } from "@/apps/owner/number-input";
import { PhotoPicker } from "../live-editor/editors/photo-picker";
import { SaveChanges, type SaveState } from "./save-changes";
import { PrepTimeField, prepProblem, withTypedPrep } from "../live-editor/editors/prep-time-field";

type Props = {
  businessId: string; pageId: string; product: CatalogProduct; index: number; count: number; categories: CatalogCategory[];
  fields: CustomField[]; optionGroups: OptionGroup[]; locale: Locale;
  errors: Record<string, string>; saving: boolean;
  onChange: (product: CatalogProduct) => void; onSave: () => void;
  onDuplicate: () => void; onDelete: () => void; onMove: (offset: -1 | 1) => void;
  /** The Save changes button's state, and that the owner changed something a save would send. */
  save?: SaveState | undefined; onEdit?: () => void;
  /** Guests certainly do not see this product now, so deleting it takes nothing from them. */
  unseenByGuests?: boolean;
  /** A number box of this product holds something that is not a number: no save may send the older one. */
  onBadNumber?: (productId: string, bad: boolean) => void;
};
const text = (locale: Locale, en: string, ar: string) => locale === "en" ? en : ar;

export function ProductCard({ businessId, pageId, product, index, count, categories, fields, optionGroups, locale, errors, saving, onChange, onSave, onDuplicate, onDelete, onMove, save, onEdit, unseenByGuests, onBadNumber }: Props) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [price, setPriceInput] = useState(product.priceMinor == null ? "" : (product.priceMinor / 100).toFixed(2));
  const [priceError, setPriceError] = useState("");
  // only a typed zero stays here (and blocks Save): every other keystroke goes straight into the draft
  const [prepTyped, setPrepTyped] = useState<string | null>(null);
  const [badBoxes, setBadBoxes] = useState<string[]>([]);
  const markBox = (box: string, bad: boolean) => setBadBoxes((now) => bad === now.includes(box) ? now : bad ? [...now, box] : now.filter((entry) => entry !== box));
  const badNumber = Boolean(priceError) || prepTyped !== null || badBoxes.length > 0;
  useEffect(() => {
    onBadNumber?.(product.id, badNumber);
    return () => onBadNumber?.(product.id, false);
  }, [badNumber]);
  // The switch answers later than it was pressed: it changes the product as it is by then, not as it was.
  const latest = useRef(product);
  latest.current = product;
  const title = product.title[locale] || product.title.en || product.title.ar || product.productCode;
  const titleError = errors[`${product.id}:title.en`] || errors[`${product.id}:title.ar`];
  const set = (patch: Partial<CatalogProduct>) => { onEdit?.(); onChange({ ...product, ...patch }); };
  // Opened by a refused save, it stays open while the owner types the fix.
  const opened = useRef(false);
  if (titleError || errors[`${product.id}:numbers`]) opened.current = true;
  function setPrice(input: string) {
    setPriceInput(input);
    onEdit?.();
    if (!input.trim()) { setPriceError(""); set({ priceMinor: null, priceVisible: false }); return; }
    const minor = parseCatalogPriceMinor(input);
    if (minor === undefined) { setPriceError(text(locale, "Price must be at least 0, with up to two decimal places.", "يجب ألا يقل السعر عن 0 وألا يتجاوز منزلتين عشريتين.")); return; }
    setPriceError("");
    set({ priceMinor: minor, priceVisible: true });
  }
  function setPrep(typed: string) {
    const blocked = prepProblem(typed, locale);
    setPrepTyped(blocked ? typed : null);
    if (!blocked) set({ details: withTypedPrep(product.details ?? {}, typed) });
  }
  function updateCustom(field: CustomField, value: unknown) {
    const values = { ...(product.customFields ?? {}) };
    if (value == null || value === "") delete values[field.fieldKey];
    else values[field.fieldKey] = value;
    set({ customFields: values });
  }
  // A product whose title blocks the save opens by itself, so the red field is in view (browser test 2026-12-21: Save categories did nothing visible on an Arabic page).
  return <details role="group" aria-label={product.productCode} className="rounded-md border" data-testid={`product-${product.productCode}`} data-help="catalog.product" data-help-item={product.id} open={opened.current ? true : undefined}>
    {/* The name has its own line; a lesson reads it from this first child. */}
    <summary data-help="catalog.product.open" className="grid cursor-pointer justify-items-start gap-1 p-3">
      <span className="w-full min-w-0 break-words font-medium">{title}</span>
      <span className="text-sm text-muted-foreground">
        {product.priceMinor == null ? text(locale, "No price", "بلا سعر") : (product.priceMinor / 100).toFixed(2)}
        {isSoldOutNow(product.soldOutUntilUtc) && <> · <span className="text-destructive">{text(locale, "Sold out today", "نفد اليوم")}</span></>}
        {!product.visible && <> · <span className="font-medium text-foreground">{text(locale, "Hidden", "مخفي")}</span></>}
      </span>
      {(titleError || !product.categoryIds?.length) && <span className="flex flex-wrap gap-2">
        {titleError && <Badge variant="destructive">{text(locale, "Needs a title", "محتاج عنوان")}</Badge>}
        {!product.categoryIds?.length && <Badge variant="destructive">{text(locale, "Not shown: no category", "لا يظهر: بلا فئة")}</Badge>}
      </span>}
    </summary>
    <div className="grid gap-3 border-t p-3 sm:grid-cols-2">
      <p className="min-w-0 text-sm text-muted-foreground [overflow-wrap:anywhere] sm:col-span-2">{text(locale, "Product code", "رمز المنتج")}: <bdi>{product.productCode}</bdi></p>
      <div className="sm:col-span-2">
        <PhotoPicker ctx={{ businessId, pageId, locale }} slot="catalog" label={text(locale, "Photo", "الصورة")} alt={title}
          image={product.imageAssetId ? { src: "", alt: title, mediaAssetId: product.imageAssetId, ...(product.imageContentType ? { mediaContentType: product.imageContentType } : {}) } : null}
          onChange={(next) => set({ imageAssetId: next.mediaAssetId ?? null, imageContentType: next.mediaContentType ?? null })} />
      </div>
      <div data-help="catalog.product.words" className="grid gap-3 sm:col-span-2 sm:grid-cols-2">
        <label className="grid gap-1 text-sm">{text(locale, "English title", "العنوان بالإنجليزية")}
          <Input value={product.title.en ?? ""} maxLength={200} aria-invalid={Boolean(errors[`${product.id}:title.en`])} aria-describedby={errors[`${product.id}:title.en`] ? `${product.id}-title-en-error` : undefined} onChange={(event) => set({ title: { ...product.title, en: event.target.value } })} />
          {errors[`${product.id}:title.en`] && <span id={`${product.id}-title-en-error`} className="text-destructive">{errors[`${product.id}:title.en`]}</span>}
        </label>
        <label className="grid gap-1 text-sm">{text(locale, "Arabic title", "العنوان بالعربية")}
          <Input dir="rtl" value={product.title.ar ?? ""} maxLength={200} aria-invalid={Boolean(errors[`${product.id}:title.ar`])} aria-describedby={errors[`${product.id}:title.ar`] ? `${product.id}-title-ar-error` : undefined} onChange={(event) => set({ title: { ...product.title, ar: event.target.value } })} />
          {errors[`${product.id}:title.ar`] && <span id={`${product.id}-title-ar-error`} className="text-destructive">{errors[`${product.id}:title.ar`]}</span>}
        </label>
        <label className="grid gap-1 text-sm">{text(locale, "English description", "الوصف بالإنجليزية")}
          <Textarea value={product.description?.en ?? ""} maxLength={2000} onChange={(event) => set({ description: { ...product.description, en: event.target.value } })} />
        </label>
        <label className="grid gap-1 text-sm">{text(locale, "Arabic description", "الوصف بالعربية")}
          <Textarea dir="rtl" value={product.description?.ar ?? ""} maxLength={2000} onChange={(event) => set({ description: { ...product.description, ar: event.target.value } })} />
        </label>
      </div>
      <label className="grid gap-1 text-sm">{text(locale, "Price (optional)", "السعر (اختياري)")}
        <Input data-help="catalog.product.price" inputMode="decimal" value={price} aria-invalid={Boolean(priceError || errors[`${product.id}:priceMinor`])} aria-describedby={priceError || errors[`${product.id}:priceMinor`] ? `${product.id}-price-error` : undefined} onChange={(event) => setPrice(plainDigits(event.target.value))} />
        {(priceError || errors[`${product.id}:priceMinor`]) && <span id={`${product.id}-price-error`} className="text-destructive">{priceError || errors[`${product.id}:priceMinor`]}</span>}
      </label>
      <label data-help="catalog.product.category" className="grid gap-1 text-sm">{text(locale, "Category", "الفئة")}
        <Select items={{ none: text(locale, "No category", "بلا فئة"), ...Object.fromEntries(categories.map((category) => [category.id, category.title[locale] || category.title.en || category.id])) }} value={product.categoryIds?.[0] ?? "none"} onValueChange={(value) => set({ categoryIds: value && value !== "none" ? [value] : [] })}>
          <SelectTrigger aria-label={text(locale, "Category", "الفئة")} className="w-full"><SelectValue placeholder={text(locale, "No category", "بلا فئة")} /></SelectTrigger>
          <SelectContent><SelectItem value="none">{text(locale, "No category", "بلا فئة")}</SelectItem>{categories.map((category) => <SelectItem key={category.id} value={category.id}>{category.title[locale] || category.title.en || category.id}</SelectItem>)}</SelectContent>
        </Select>
      </label>
      <div className="sm:col-span-2">
        <PrepTimeField id={`${product.id}-ready-in`} locale={locale} details={product.details} typed={prepTyped} onType={setPrep} />
      </div>
      <label data-help="catalog.product.hidden" className="flex items-center gap-2 text-sm"><Checkbox checked={!product.visible} onCheckedChange={(checked) => set({ visible: !checked })} />{text(locale, "Hidden from customers", "مخفي عن العملاء")}</label>
      {/* Sold out today replaced the Availability list, whose labels guests never saw; old saved labels are kept and ignored. */}
      <SoldOutSwitch businessId={businessId} pageId={pageId} productId={product.id} until={product.soldOutUntilUtc} locale={locale}
        onChange={(until) => onChange({ ...latest.current, soldOutUntilUtc: until })} />
      <ProductAdvanced product={product} locale={locale} onChange={set} onBad={markBox} />
      {fields.map((field) => {
        const value = product.customFields?.[field.fieldKey];
        const label = field.label[locale] || field.fieldKey;
        const options = optionGroups.find((group) => group.id === field.optionGroupId)?.options ?? [];
        return <label key={field.fieldKey} className="grid gap-1 text-sm">{label}{field.required ? " *" : ""}
          {field.valueType === "boolean" ? <span className="flex items-center gap-2"><Checkbox checked={value === true} onCheckedChange={(checked) => updateCustom(field, checked)} />{label}</span>
            : field.valueType === "select" ? <Select items={{ none: text(locale, "Choose…", "اختر…"), ...Object.fromEntries(options.map((option) => [option.value, option.label[locale] || option.value])) }} value={typeof value === "string" ? value : "none"} onValueChange={(nextValue) => updateCustom(field, nextValue === "none" ? null : nextValue)}><SelectTrigger aria-label={label} className="w-full"><SelectValue placeholder={text(locale, "Choose…", "اختر…")} /></SelectTrigger><SelectContent><SelectItem value="none">{text(locale, "Choose…", "اختر…")}</SelectItem>{options.map((option) => <SelectItem key={option.value} value={option.value}>{option.label[locale] || option.value}</SelectItem>)}</SelectContent></Select>
              : field.valueType === "multi_select" ? <select required={field.required} className="min-h-9 rounded-md border bg-background px-3 text-sm" multiple value={Array.isArray(value) ? value as string[] : []} onChange={(event) => updateCustom(field, Array.from(event.target.selectedOptions, (option) => option.value))}>{options.map((option) => <option key={option.value} value={option.value}>{option.label[locale] || option.value}</option>)}</select>
              : field.valueType === "number" ? <NumberInput required={field.required} value={value == null ? "" : String(value)} read={readDecimal} onBad={(bad) => markBox(`field.${field.fieldKey}`, bad)} error={text(locale, "Enter a number.", "أدخل رقمًا.")} onValue={(next) => updateCustom(field, next)} />
              : <Input required={field.required} type="text" value={value == null ? "" : String(value)} onChange={(event) => updateCustom(field, event.target.value)} />}
        </label>;
      })}
      <div className="sm:col-span-2">
        <SaveChanges state={save} locale={locale} disabled={saving || Boolean(titleError) || badNumber} onSave={onSave} />
      </div>
      <div data-help="catalog.product.actions" className="flex flex-wrap items-center gap-2 sm:col-span-2">
        <Button type="button" variant="outline" data-help="catalog.product.duplicate" disabled={saving} onClick={onDuplicate}>{text(locale, "Duplicate", "تكرار")}</Button>
        <Button type="button" variant="destructive" data-help="catalog.product.delete" aria-haspopup="dialog" disabled={saving} onClick={() => setConfirmDelete(true)}>{text(locale, "Delete", "حذف")}</Button>
        <Button type="button" variant="outline" aria-label={locale === "ar" ? "تحريك لأعلى" : "Move up"} disabled={index === 0 || saving} onClick={() => onMove(-1)}>{text(locale, "Up", "لأعلى")}</Button>
        <Button type="button" variant="outline" aria-label={locale === "ar" ? "تحريك لأسفل" : "Move down"} disabled={index === count - 1 || saving} onClick={() => onMove(1)}>{text(locale, "Down", "لأسفل")}</Button>
      </div>
    </div>
    <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
      <AlertDialogContent><AlertDialogHeader><AlertDialogTitle className="break-words">{text(locale, `Delete ${title}?`, `تحذف «${title}»؟`)}</AlertDialogTitle><AlertDialogDescription>{unseenByGuests
        ? text(locale, "You can’t get it back.", "مش هتقدر ترجّعه.")
        : text(locale, "Guests still see it until you publish. You can’t get it back.", "العملاء هيفضلوا شايفينه لحد ما تنشر. ومش هتقدر ترجّعه.")}</AlertDialogDescription></AlertDialogHeader>
        <AlertDialogFooter data-help="catalog.product.delete.confirm"><AlertDialogCancel>{text(locale, "Cancel", "إلغاء")}</AlertDialogCancel><AlertDialogAction variant="destructive" onClick={onDelete}>{text(locale, "Delete", "حذف")}</AlertDialogAction></AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </details>;
}

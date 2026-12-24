// Owns editing product option groups, tags (shared picker), includes and free facts within the catalog product form.
// The item's "Ready in" fact is edited by its own field (live-editor/editors/prep-time-field.tsx), so it is not listed here.
import { useState } from "react";
import { Button } from "@/apps/shared/components/ui/button";
import { Checkbox } from "@/apps/shared/components/ui/checkbox";
import { Input } from "@/apps/shared/components/ui/input";
import { ProductTagsPicker } from "@/apps/owner/screens/live-editor/editors/product-tags-picker";
import { productTagsFrom, withProductTags } from "@/apps/owner/screens/live-editor/editors/product-tags";
import { NumberInput } from "@/apps/owner/number-input";
import { priceHint, readHundredths, readWhole } from "@/apps/owner/number-text";
import { isPrepFact } from "@/workers/phase1-foundation/src/domain/prep-time";
import { choiceLabel, isPricedChoice, type CatalogProduct, type Locale, type Localized, type OptionChoice } from "./catalog-model";

const text = (locale: Locale, en: string, ar: string) => locale === "en" ? en : ar;
type Props = { product: CatalogProduct; locale: Locale; onChange: (patch: Partial<CatalogProduct>) => void; onBad?: (box: string, bad: boolean) => void };
const MAX_ADD_ON = 100_000_000;
/** A choice's add-on in minor units; an empty box adds nothing. */
const readAddOn = (typed: string): number | undefined => {
  const minor = readHundredths(typed);
  return minor === null ? 0 : minor !== undefined && minor <= MAX_ADD_ON ? minor : undefined;
};
const readMax = (typed: string): number | undefined => {
  const value = readWhole(typed);
  return value !== null && value !== undefined && value >= 1 && value <= 20 ? value : undefined;
};
const val = (item: unknown, locale: Locale) => typeof item === "string" ? item : item && typeof item === "object" ? String((item as Record<string, unknown>)[locale] ?? "") : "";

export function ProductAdvanced({ product, locale, onChange, onBad }: Props) {
  const details = product.details ?? {};
  // A fact typed by hand as "Ready in" moves to its field only once the owner leaves it, never while they type.
  const [typingIn, setTypingIn] = useState<number | null>(null);
  const prepAt = (details.facts ?? []).findIndex(isPrepFact);
  const inField = prepAt >= 0 && prepAt !== typingIn && Object.values(details.facts![prepAt]!.value).some((value) => value?.trim()) ? prepAt : -1;
  return <>
    <section data-help="catalog.product.details" className="grid gap-2 sm:col-span-2" aria-label={text(locale, "Product details", "تفاصيل المنتج")}>
      <h3 className="font-medium">{text(locale, "Product details", "تفاصيل المنتج")}</h3>
      <ProductTagsPicker locale={locale} tags={productTagsFrom(details)} onChange={(tags) => onChange({ details: withProductTags(details, tags) })} />
      <label className="grid gap-1 text-sm">{text(locale, "Includes (one per line, up to 12)", "يشمل (سطر لكل عنصر، حتى 12)")}
        <textarea className="min-h-20 rounded-md border bg-background px-3 py-2 text-sm" value={(details.includes ?? []).map((item) => val(item, locale)).join("\n")} onChange={(event) => onChange({ details: { ...details, includes: event.target.value.split("\n").slice(0, 12).map((line) => ({ [locale]: line })) } })} />
      </label>
      {(details.facts ?? []).map((fact, index) => index === inField ? null : <div className="grid gap-2 sm:grid-cols-2" key={index} onFocus={() => setTypingIn(index)} onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setTypingIn(null); }}>{(["label", "value"] as const).map((key) => <label className="grid gap-1 text-sm" key={key}>{text(locale, key === "label" ? "Fact label" : "Fact value", key === "label" ? "عنوان المعلومة" : "قيمة المعلومة")}<Input maxLength={40} value={val(fact[key], locale)} onChange={(event) => onChange({ details: { ...details, facts: details.facts?.map((item, at) => at === index ? { ...item, [key]: { ...item[key], [locale]: event.target.value } } : item) } })} /></label>)}<Button type="button" variant="outline" onClick={() => onChange({ details: { ...details, facts: details.facts?.filter((_, at) => at !== index) } })}>{text(locale, "Remove fact", "حذف المعلومة")}</Button></div>)}
      {(details.facts?.length ?? 0) < 6 && <Button type="button" variant="outline" onClick={() => onChange({ details: { ...details, facts: [...(details.facts ?? []), { label: { [locale]: "" }, value: { [locale]: "" } }] } })}>{text(locale, "Add fact", "إضافة معلومة")}</Button>}
      {inField >= 0 && (details.facts?.length ?? 0) >= 6 && <p className="text-xs text-muted-foreground">{text(locale, "6 facts at most, counting Ready in.", "٦ معلومات بالكثير، ومنها «جاهز خلال».")}</p>}
    </section>
    <section data-help="catalog.product.options" className="grid gap-2 sm:col-span-2" aria-label={text(locale, "Option groups", "مجموعات الخيارات")}><h3 className="font-medium">{text(locale, "Options", "الخيارات")}</h3>
      {/* Read by a lesson only: this product has no choices yet. */}
      {!product.options.length && <span data-help="catalog.product.options.none" className="sr-only" />}
      {product.options.map((group, index) => <fieldset key={group.id} className="grid gap-2 rounded-md border p-3 sm:grid-cols-2"><legend className="px-1 text-sm">{text(locale, "Option group", "مجموعة خيارات")}</legend>
        {(["en", "ar"] as const).map((lang) => <label className="grid gap-1 text-sm" key={lang}>{lang === "en" ? "English group title" : "عنوان المجموعة بالعربية"}<Input dir={lang === "ar" ? "rtl" : undefined} maxLength={200} value={val(group.title, lang)} onChange={(event) => onChange({ options: product.options.map((item, at) => at === index ? { ...item, title: { ...item.title, [lang]: event.target.value } } : item) })} /></label>)}
        <label className="grid gap-1 text-sm">{text(locale, "Selection", "طريقة الاختيار")}<select className="min-h-9 rounded-md border bg-background px-3 text-sm" value={group.selection ?? "single"} onChange={(event) => onChange({ options: product.options.map((item, at) => at === index ? event.target.value === "multi" ? { ...item, selection: "multi", max: item.max ?? 1, defaultValue: undefined } : { ...item, selection: "single", max: undefined } : item) })}><option value="single">{text(locale, "Single choice", "اختيار واحد")}</option><option value="multi">{text(locale, "Multiple choices", "اختيارات متعددة")}</option></select></label>
        <label className="flex items-center gap-2 text-sm"><Checkbox checked={group.required ?? false} onCheckedChange={(checked) => onChange({ options: product.options.map((item, at) => at === index ? { ...item, required: Boolean(checked) } : item) })} />{text(locale, "Required", "مطلوب")}</label>
        {(group.selection ?? "single") === "multi" && <label className="grid gap-1 text-sm">{text(locale, "Choose up to", "اختر حتى")}<NumberInput inputMode="numeric" value={String(group.max ?? 1)} read={readMax} onBad={(bad) => onBad?.(`max.${group.id}`, bad)} error={text(locale, "Enter a number from 1 to 20.", "اكتب رقم من ١ إلى ٢٠.")} onValue={(max) => { if (max !== null) onChange({ options: product.options.map((item, at) => at === index ? { ...item, max } : item) }); }} /><span className="text-xs text-muted-foreground">{text(locale, "Choices. The most a guest can pick in this group (1 to 20).", "خيارات. أقصى عدد يختاره العميل في هذه المجموعة (من ١ إلى ٢٠).")}</span></label>}
        {group.values.map((choice: OptionChoice, at) => { const wrapped: { label: string | Partial<Localized>; priceMinorDelta?: number; soldOut?: boolean } = isPricedChoice(choice) ? choice : { label: choice }; const label = wrapped.label; const currentLabel = choiceLabel(choice, locale); const delta = wrapped.priceMinorDelta ?? 0; const mod = (change: Partial<{ label: string | Partial<Localized>; priceMinorDelta: number; soldOut: boolean }>) => onChange({ options: product.options.map((item, gi) => gi === index ? { ...item, values: item.values.map((entry, ci) => ci === at ? { ...wrapped, ...change } : entry), ...(typeof change.label === "string" && item.defaultValue === currentLabel ? { defaultValue: change.label } : {}) } : item) }); return <div className="grid gap-2 rounded border p-2 sm:col-span-2 sm:grid-cols-2" key={at}>
          {(["en", "ar"] as const).map((lang) => <label className="grid gap-1 text-sm" key={lang}>{lang === "en" ? "English choice" : "الخيار بالعربية"}<Input dir={lang === "ar" ? "rtl" : undefined} maxLength={200} value={val(label, lang)} onChange={(event) => mod({ label: { ...(typeof label === "object" ? label : {}), [lang]: event.target.value } })} /></label>)}
          <label className="grid gap-1 text-sm">{text(locale, "Price add-on", "إضافة للسعر")}<NumberInput value={(delta / 100).toFixed(2)} read={readAddOn} onBad={(bad) => onBad?.(`add-on.${group.id}.${at}`, bad)} error={priceHint(locale)} onValue={(amount) => { if (amount !== null) mod({ priceMinorDelta: amount }); }} /><span className="text-xs text-muted-foreground">{text(locale, "In page currency", "بعملة الصفحة")}</span></label>
          <label data-help="catalog.product.choice.sold-out" className="flex items-center gap-2 text-sm"><Checkbox checked={wrapped.soldOut ?? false} onCheckedChange={(checked) => mod({ soldOut: Boolean(checked) })} />{text(locale, "Sold out", "نفد من المخزون")}</label>
          <Button type="button" variant="outline" onClick={() => onChange({ options: product.options.map((item, gi) => gi === index ? { ...item, values: item.values.filter((_, ci) => ci !== at), defaultValue: undefined, ...(item.selection === "multi" ? { max: Math.max(1, Math.min(item.max ?? 1, item.values.length - 1)) } : {}) } : item) })}>{text(locale, "Remove choice", "حذف الخيار")}</Button></div>; })}
        <Button type="button" variant="outline" onClick={() => onChange({ options: product.options.map((item, at) => at === index ? { ...item, values: [...item.values, { label: { [locale]: "" } }] } : item) })}>{text(locale, "Add choice", "إضافة خيار")}</Button>
        <Button type="button" variant="destructive" onClick={() => onChange({ options: product.options.filter((_, at) => at !== index) })}>{text(locale, "Remove group", "حذف المجموعة")}</Button>
      </fieldset>)}
      <Button type="button" variant="outline" onClick={() => onChange({ options: [...product.options, { id: crypto.randomUUID(), title: { en: "", ar: "" }, values: [{ label: { en: "", ar: "" } }] }] })}>{text(locale, "Add option group", "إضافة مجموعة خيارات")}</Button>
    </section>
  </>;
}

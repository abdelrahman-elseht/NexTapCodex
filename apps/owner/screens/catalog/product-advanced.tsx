// Owns the typed details on a product's page, each a quiet line with its current value: tags (shared picker), what comes
// with it (details.includes), more info (details.facts), and the business's own fields. "Ready in" has its own line.
import { useState } from "react";
import { Plus, X } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { Checkbox } from "@/apps/shared/components/ui/checkbox";
import { Input } from "@/apps/shared/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/apps/shared/components/ui/select";
import { ProductTagsPicker } from "@/apps/owner/screens/live-editor/editors/product-tags-picker";
import { productTagLabel, productTagsFrom, withProductTags } from "@/apps/owner/screens/live-editor/editors/product-tags";
import { NumberInput } from "@/apps/owner/number-input";
import { readDecimal } from "@/apps/owner/number-text";
import { isPrepFact } from "@/workers/phase1-foundation/src/domain/prep-time";
import { INCLUDE_LINE_MAX, INCLUDES_MAX, type CatalogProduct, type CustomField, type Locale, type Localized, type OptionGroup } from "./catalog-model";
import { addButton, QuietLine } from "./sheet-parts";

const text = (locale: Locale, en: string, ar: string) => locale === "en" ? en : ar;
const FACTS_MAX = 6;

type Props = {
  product: CatalogProduct; locale: Locale; language: Locale; onChange: (patch: Partial<CatalogProduct>) => void; onBad?: (box: string, bad: boolean) => void;
  fields: CustomField[]; optionGroups: OptionGroup[];
  /** Why "What's included" cannot be saved as typed. */
  includesError?: string | undefined;
  /** Which line of the page is open. */
  open: string | null; onToggle: (line: string) => void;
};


export function ProductAdvanced({ product, locale, language, onChange, onBad, fields, optionGroups, includesError, open, onToggle }: Props) {
  const details = product.details ?? {};
  const order = [language, language === "en" ? "ar" : "en"] as const;
  // A fact typed by hand as "Ready in" moves to its own line only once the owner leaves it, never while they type.
  const [typingIn, setTypingIn] = useState<number | null>(null);
  const facts = details.facts ?? [];
  const prepAt = facts.findIndex(isPrepFact);
  const inField = prepAt >= 0 && prepAt !== typingIn && Object.values(facts[prepAt]!.value).some((value) => value?.trim()) ? prepAt : -1;
  const shownFacts = facts.filter((_, index) => index !== inField);
  const tags = productTagsFrom(details);
  const factNames = shownFacts.map((fact) => fact.label[locale] || fact.label[language]).filter(Boolean);

  // One row is one thing that comes with it; a row left empty is not saved.
  const includes = details.includes ?? [];
  const setIncludes = (next: Array<Partial<Localized>>) => onChange({ details: { ...details, includes: next } });
  const includedNames = includes.map((item) => item[locale]?.trim() || item[language]?.trim() || "").filter(Boolean);
  const setFact = (index: number, key: "label" | "value", lang: Locale, value: string) =>
    onChange({ details: { ...details, facts: facts.map((item, at) => at === index ? { ...item, [key]: { ...item[key], [lang]: value } } : item) } });
  const halfFact = (fact: (typeof facts)[number]) => {
    const has = (entry: Partial<Localized>) => Boolean(entry.en?.trim() || entry.ar?.trim());
    return (has(fact.label) || has(fact.value)) && !(fact.label[language]?.trim() && fact.value[language]?.trim());
  };

  function updateCustom(field: CustomField, value: unknown) {
    const values = { ...(product.customFields ?? {}) };
    if (value == null || value === "") delete values[field.fieldKey];
    else values[field.fieldKey] = value;
    onChange({ customFields: values });
  }
  const filledFields = fields.filter((field) => product.customFields?.[field.fieldKey] !== undefined).length;
  const missingField = fields.some((field) => field.required && product.customFields?.[field.fieldKey] === undefined);

  return <div data-help="catalog.product.details">
    <QuietLine label={text(locale, "Tags", "العلامات")} help="catalog.product.tags" value={tags.map((tag) => productTagLabel(tag, locale)).join(text(locale, ", ", "، ")) || text(locale, "Vegan, spicy…", "نباتي، حار…")} open={open === "tags"} onToggle={() => onToggle("tags")}>
      <ProductTagsPicker titled={false} locale={locale} tags={tags} onChange={(next) => onChange({ details: withProductTags(details, next) })} />
    </QuietLine>
    <QuietLine label={text(locale, "Comes with", "يأتي معه")} help="catalog.product.includes" bad={Boolean(includesError)} value={includedNames.join(text(locale, ", ", "، ")) || text(locale, "Bread, a drink…", "خبز، مشروب…")} open={open === "includes" || Boolean(includesError)} onToggle={() => onToggle("includes")}>
      <div className="grid gap-2">
        <p className="text-xs text-muted-foreground">{text(locale, "Things the customer gets with it, at no extra price.", "أشياء يحصل عليها العميل معه بدون سعر إضافي.")}</p>
        {includes.map((item, index) => <div key={index} className="flex items-center gap-2">
          {order.map((lang) => <Input key={lang} dir={lang === "ar" ? "rtl" : "ltr"} maxLength={INCLUDE_LINE_MAX} value={item[lang] ?? ""} className="h-11 min-w-0 flex-1"
            placeholder={lang === "en" ? "In English" : "بالعربية"} aria-label={lang === "en" ? text(locale, `Item ${index + 1} in English`, `الشيء ${index + 1} بالإنجليزية`) : text(locale, `Item ${index + 1} in Arabic`, `الشيء ${index + 1} بالعربية`)}
            onChange={(event) => setIncludes(includes.map((entry, at) => at === index ? { ...entry, [lang]: event.target.value } : entry))} />)}
          <Button type="button" variant="ghost" size="touch-icon" className="shrink-0" aria-label={text(locale, `Remove item ${index + 1}`, `حذف الشيء ${index + 1}`)} onClick={() => setIncludes(includes.filter((_, at) => at !== index))}><X aria-hidden="true" /></Button>
        </div>)}
        {includesError && <p role="alert" className="text-sm text-destructive">{includesError}</p>}
        {includes.length < INCLUDES_MAX && <Button type="button" variant="outline" size="touch" className={addButton} data-help="catalog.product.includes.add" onClick={() => setIncludes([...includes, {}])}><Plus aria-hidden="true" />{text(locale, "Add a thing", "أضف شيئًا")}</Button>}
      </div>
    </QuietLine>
    <QuietLine label={text(locale, "More info", "معلومات أكثر")} help="catalog.product.facts" bad={shownFacts.some(halfFact)} value={factNames.join(text(locale, ", ", "، ")) || text(locale, "Calories, size…", "السعرات، الحجم…")} open={open === "facts"} onToggle={() => onToggle("facts")}>
      <div className="grid gap-3">
        {facts.map((fact, index) => index === inField ? null : <div key={index} className="grid gap-1.5 border-b pb-3" onFocus={() => setTypingIn(index)} onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setTypingIn(null); }}>
          <div className="flex items-center gap-2">
            <div className="grid min-w-0 flex-1 grid-cols-2 gap-2 text-sm font-medium"><span>{text(locale, "Name", "الاسم")}</span><span>{text(locale, "Answer", "القيمة")}</span></div>
            <Button type="button" variant="ghost" size="touch-icon" className="-my-2 shrink-0" aria-label={text(locale, "Remove this info", "حذف هذه المعلومة")} onClick={() => onChange({ details: { ...details, facts: facts.filter((_, at) => at !== index) } })}><X aria-hidden="true" /></Button>
          </div>
          {order.map((lang, row) => <div key={lang} className="grid grid-cols-2 gap-2">{(["label", "value"] as const).map((key) => <Input key={key} dir={lang === "ar" ? "rtl" : "ltr"} maxLength={40} value={fact[key][lang] ?? ""} className="h-11 min-w-0"
            placeholder={row === 0 ? key === "label" ? lang === "en" ? "e.g. Calories" : "مثال: السعرات" : lang === "en" ? "e.g. 120" : "مثال: ١٢٠" : lang === "en" ? "In English" : "بالعربية"}
            aria-label={`${key === "label" ? text(locale, "Info name", "اسم المعلومة") : text(locale, "Info answer", "قيمة المعلومة")}, ${lang === "en" ? text(locale, "English", "بالإنجليزية") : text(locale, "Arabic", "بالعربية")}`}
            onChange={(event) => setFact(index, key, lang, event.target.value)} />)}</div>)}
          {halfFact(fact) && <p className="text-sm text-destructive">{language === "en" ? text(locale, "Fill the name and the answer in English.", "اكتب الاسم والقيمة بالإنجليزية.") : text(locale, "Fill the name and the answer in Arabic.", "اكتب الاسم والقيمة بالعربية.")}</p>}
        </div>)}
        {facts.length < FACTS_MAX && <Button type="button" variant="outline" size="touch" className={addButton} data-help="catalog.product.facts.add" onClick={() => onChange({ details: { ...details, facts: [...facts, { label: {}, value: {} }] } })}><Plus aria-hidden="true" />{text(locale, "Add info", "أضف معلومة")}</Button>}
        {inField >= 0 && facts.length >= FACTS_MAX && <p className="text-xs text-muted-foreground">{text(locale, "6 at most, counting Ready in.", "٦ بالكثير، ومنها «جاهز خلال».")}</p>}
      </div>
    </QuietLine>
    {fields.length > 0 && <QuietLine label={text(locale, "More details", "تفاصيل أخرى")} help="catalog.product.fields" bad={missingField}
      value={missingField ? text(locale, "Something is missing", "ينقصها شيء") : filledFields ? String(filledFields) : text(locale, "None", "بلا")} open={open === "fields" || missingField} onToggle={() => onToggle("fields")}>
      <div className="grid gap-3">
        {fields.map((field) => {
          const value = product.customFields?.[field.fieldKey];
          const label = field.label[locale] || field.fieldKey;
          const options = optionGroups.find((group) => group.id === field.optionGroupId)?.options ?? [];
          return <label key={field.fieldKey} className="grid gap-1 text-sm">{label}{field.required ? " *" : ""}
            {field.valueType === "boolean" ? <span className="flex items-center gap-2"><Checkbox checked={value === true} onCheckedChange={(checked) => updateCustom(field, checked)} />{label}</span>
              : field.valueType === "select" ? <Select items={{ none: text(locale, "Choose…", "اختر…"), ...Object.fromEntries(options.map((option) => [option.value, option.label[locale] || option.value])) }} value={typeof value === "string" ? value : "none"} onValueChange={(nextValue) => updateCustom(field, nextValue === "none" ? null : nextValue)}><SelectTrigger aria-label={label} className="w-full"><SelectValue placeholder={text(locale, "Choose…", "اختر…")} /></SelectTrigger><SelectContent><SelectItem value="none">{text(locale, "Choose…", "اختر…")}</SelectItem>{options.map((option) => <SelectItem key={option.value} value={option.value}>{option.label[locale] || option.value}</SelectItem>)}</SelectContent></Select>
                : field.valueType === "multi_select" ? <select required={field.required} className="min-h-9 rounded-md border bg-background px-3 text-sm" multiple value={Array.isArray(value) ? value as string[] : []} onChange={(event) => updateCustom(field, Array.from(event.target.selectedOptions, (option) => option.value))}>{options.map((option) => <option key={option.value} value={option.value}>{option.label[locale] || option.value}</option>)}</select>
                  : field.valueType === "number" ? <NumberInput required={field.required} value={value == null ? "" : String(value)} read={readDecimal} onBad={(bad) => onBad?.(`field.${field.fieldKey}`, bad)} error={text(locale, "Enter a number.", "أدخل رقمًا.")} onValue={(next) => updateCustom(field, next)} />
                    : <Input required={field.required} type="text" value={value == null ? "" : String(value)} onChange={(event) => updateCustom(field, event.target.value)} />}
          </label>;
        })}
      </div>
    </QuietLine>}
  </div>;
}

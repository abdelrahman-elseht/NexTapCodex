// Owns the option-group form shared by the product and bundle editors: group names, choices typed and removed by tap, the page-language text of each choice,
// choices that are other catalog items (an add-on on a product, or a pick inside a combo): the page shows that item's live name, photo and price,
// and a product choice's own photo (Cheesy fries), which the item window turns to when the customer picks that choice.
// Excludes saving (catalog-api.ts, offers-api.ts) and the rest of each form; the stored option shape is the catalog's (catalog-model.ts).
import type { Dispatch, KeyboardEvent, SetStateAction } from "react";
import { Input } from "@/apps/shared/components/ui/input";
import { Button } from "@/apps/shared/components/ui/button";
import { choiceLabel, isPricedChoice, type CatalogOption, type CatalogProduct, type OptionChoice } from "@/apps/owner/screens/catalog/catalog-model";
import { pick, type Locale } from "../copy";
import { suggestCatalogTranslation } from "./catalog-translation";
import { Chips, Field } from "./controls";
import { PhotoPicker, type EditorContext } from "./photo-picker";

/** A choice as the form edits it. price (minor units) and soldOut come from the stored choice and are kept as they were;
 * productId makes it another catalog item, where no price means the item's own price and 0 means included. */
export type OptionDraftValue = { value: string; other: string; price?: number; soldOut?: boolean; productId?: string; imageAssetId?: string; imageType?: "image/avif" | "image/webp" };
/** An option group as the form edits it: page-language text only; rest keeps the group's stored rules (single or multi, required, default, max). */
export type OptionDraft = { id: string; name: string; otherName: string; values: OptionDraftValue[]; rest?: Pick<CatalogOption, "selection" | "max" | "required" | "defaultValue"> };

export function optionDraftsFrom(options: CatalogOption[], locale: Locale): OptionDraft[] {
  const other = locale === "en" ? "ar" : "en";
  return options.map(({ id, title, values, ...rest }) => ({
    id,
    name: title[locale] ?? "", otherName: title[other] ?? "",
    values: values.map((value): OptionDraftValue => ({
      value: choiceLabel(value, locale), other: choiceLabel(value, other),
      ...(isPricedChoice(value) && value.priceMinorDelta !== undefined ? { price: value.priceMinorDelta } : {}),
      ...(isPricedChoice(value) && value.soldOut ? { soldOut: true } : {}),
      ...(isPricedChoice(value) && value.productId ? { productId: value.productId } : {}),
      ...(isPricedChoice(value) && value.imageAssetId ? { imageAssetId: value.imageAssetId } : {}),
    })).filter((value) => value.value),
    rest,
  }));
}

/** Converts the form's option groups back to the stored shape; returns null when a group is incomplete. */
export function optionsFrom(drafts: OptionDraft[], locale: Locale): CatalogOption[] | null {
  const options: CatalogOption[] = [];
  const other = locale === "en" ? "ar" : "en";
  for (const draft of drafts) {
    const name = draft.name.trim();
    if (!name && draft.values.length === 0) continue;
    if (!name || draft.values.length === 0) return null;
    const values = draft.values.map(({ value, other: translated, price, soldOut, productId, imageAssetId }): OptionChoice => {
      const label = { [locale]: value, ...(translated.trim() ? { [other]: translated.trim() } : {}) };
      return price === undefined && !soldOut && !productId && !imageAssetId ? label : { label, ...(price !== undefined ? { priceMinorDelta: price } : {}), ...(soldOut ? { soldOut: true } : {}), ...(productId ? { productId } : {}), ...(imageAssetId ? { imageAssetId } : {}) };
    });
    // The stored rules stay, fitted to the choices left: a removed default is dropped and a multi group picks at most all its choices.
    const { selection, required, defaultValue, max } = draft.rest ?? {};
    const rules = {
      ...(selection ? { selection } : {}),
      ...(required !== undefined ? { required } : {}),
      ...(selection !== "multi" && defaultValue && draft.values.some((entry) => entry.value === defaultValue) ? { defaultValue } : {}),
      ...(selection === "multi" ? { max: Math.max(1, Math.min(max ?? 1, values.length, 20)) } : {}),
    };
    options.push({ id: draft.id, title: { [locale]: name, ...(draft.otherName.trim() ? { [other]: draft.otherName.trim() } : {}) }, values, ...rules });
  }
  return options;
}

type Props = {
  locale: Locale; groups: OptionDraft[]; setGroups: Dispatch<SetStateAction<OptionDraft[]>>;
  /** The catalog's items, offered as choices; the item being edited is left out. */
  items?: CatalogProduct[]; excludeId?: string;
  /** A combo includes a picked item in its price; a product adds the item's price. */
  includedByDefault?: boolean;
  /** Given for a product: each typed choice can have its own photo. */
  photoCtx?: EditorContext;
};

export function OptionGroupsEditor({ locale, groups, setGroups, items = [], excludeId, includedByDefault = false, photoCtx }: Props) {
  function setChoice(index: number, valueIndex: number, change: (entry: OptionDraftValue) => OptionDraftValue) {
    setGroups((current) => current.map((group, position) => position === index ? { ...group, values: group.values.map((entry, i) => i === valueIndex ? change(entry) : entry) } : group));
  }
  const other = locale === "en" ? "ar" : "en";
  function addItem(index: number, productId: string) {
    const group = groups[index];
    const item = items.find((entry) => entry.id === productId);
    if (!group || !item || group.values.length >= 100) return;
    const value = item.title[locale]?.trim() || item.title[other]?.trim() || item.productCode;
    if (group.values.some((entry) => entry.productId === productId || entry.value === value)) return;
    updateOption(index, { ...group, values: [...group.values, { value, other: item.title[other]?.trim() ?? "", productId, ...(includedByDefault ? { price: 0 } : {}) }] });
  }

  function updateOption(index: number, next: OptionDraft) {
    setGroups((current) => current.map((entry, position) => (position === index ? next : entry)));
  }

  function addChoice(index: number, event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== "Enter") return;
    event.preventDefault();
    const value = event.currentTarget.value.trim();
    const group = groups[index];
    if (!group || !value) return;
    if (!group.values.some((entry) => entry.value === value) && group.values.length < 100) {
      const next = [...group.values, { value, other: "" }];
      updateOption(index, { ...group, values: next });
      void suggestCatalogTranslation(value, locale).then((other) => { if (!other) return; setGroups((current) => current.map((entry, position) => position === index ? { ...entry, values: entry.values.map((item, i) => i === next.length - 1 && !item.other ? { ...item, other } : item) } : entry)); });
    }
    event.currentTarget.value = "";
  }

  return (
    <div className="grid gap-3">
      <p className="text-sm font-medium">{pick(locale, "Options", "الخيارات")}</p>
      {groups.map((group, index) => (
        <div key={group.id} className="grid gap-3 rounded-lg border p-3">
          <Field id={`option-name-${index}`} label={pick(locale, "Option name", "اسم الخيار")}>
            <Input id={`option-name-${index}`} value={group.name} placeholder={pick(locale, "e.g. Milk", "مثال: الحليب")} onChange={(event) => { const value = event.target.value; updateOption(index, { ...group, name: value }); if (!group.otherName.trim()) void suggestCatalogTranslation(value, locale).then((otherName) => { if (otherName) setGroups((current) => current.map((entry, position) => position === index && !entry.otherName.trim() ? { ...entry, otherName } : entry)); }); }} className="min-h-11" />
            <Input aria-label={pick(locale, "Other language option name", "اسم الخيار باللغة الأخرى")} value={group.otherName} onChange={(event) => updateOption(index, { ...group, otherName: event.target.value })} className="mt-2 min-h-11" />
          </Field>
          <Field id={`option-choice-${index}`} label={pick(locale, "Choices", "الاختيارات")} hint={pick(locale, "Type a choice and press Enter. Tap a choice to remove it.", "اكتب اختيارًا واضغط Enter. اضغط على الاختيار لحذفه.")}>
            <Input id={`option-choice-${index}`} placeholder={pick(locale, "e.g. Oat", "مثال: شوفان")} onKeyDown={(event) => addChoice(index, event)} className="min-h-11" />
          </Field>
          {items.some((item) => item.id !== excludeId) && (
            <select aria-label={pick(locale, "Add an item from your menu as a choice", "أضف صنفًا من قائمتك كاختيار")} className="min-h-11 rounded-md border bg-background px-3 text-sm" value="" onChange={(event) => addItem(index, event.target.value)}>
              <option value="">{pick(locale, "+ Add an item from your menu", "+ أضف صنفًا من قائمتك")}</option>
              {items.filter((item) => item.id !== excludeId && !group.values.some((entry) => entry.productId === item.id)).map((item) => <option key={item.id} value={item.id}>{item.title[locale]?.trim() || item.title[other]?.trim() || item.productCode}</option>)}
            </select>
          )}
          {group.values.length > 0 && (
            <div className="grid gap-2">{group.values.map((value, valueIndex) => value.productId ? (
              <div key={`${value.productId}-${valueIndex}`} className="grid gap-2 rounded-md border p-2">
                <p className="text-sm">{value.value} <span className="text-xs text-muted-foreground">{pick(locale, "· an item from your menu: its name, photo and price follow the item", "· صنف من قائمتك: اسمه وصورته وسعره من الصنف نفسه")}</span></p>
                <select aria-label={pick(locale, "Price of this choice", "سعر هذا الاختيار")} className="min-h-11 rounded-md border bg-background px-3 text-sm" value={value.price === 0 ? "included" : value.price === undefined ? "item" : "set"} onChange={(event) => updateOption(index, { ...group, values: group.values.map((entry, i) => { if (i !== valueIndex) return entry; const base = { ...entry }; delete base.price; return event.target.value === "included" ? { ...base, price: 0 } : event.target.value === "item" ? base : entry; }) })}>
                  <option value="item">{pick(locale, "Adds the item's price", "يضيف سعر الصنف")}</option>
                  <option value="included">{pick(locale, "Included, no extra", "مشمول بلا زيادة")}</option>
                  {value.price !== undefined && value.price > 0 && <option value="set">{pick(locale, `Adds ${(value.price / 100).toFixed(2)}`, `يضيف ${(value.price / 100).toFixed(2)}`)}</option>}
                </select>
              </div>
            ) : <div key={`${value.value}-${valueIndex}`} className="grid gap-2"><Input aria-label={pick(locale, "Choice", "الخيار")} value={value.value} onChange={(event) => updateOption(index, { ...group, values: group.values.map((entry, i) => i === valueIndex ? { ...entry, value: event.target.value } : entry) })} /><Input aria-label={pick(locale, "Choice in other language", "الخيار باللغة الأخرى")} value={value.other} onChange={(event) => updateOption(index, { ...group, values: group.values.map((entry, i) => i === valueIndex ? { ...entry, other: event.target.value } : entry) })} />
              {photoCtx && (
                <div className="grid gap-2">
                  <PhotoPicker ctx={photoCtx} slot="catalog" label={pick(locale, `Photo for ${value.value} (optional)`, `صورة ${value.value} (اختياري)`)} alt={value.value}
                    image={value.imageAssetId ? { src: "", alt: value.value, mediaAssetId: value.imageAssetId, ...(value.imageType ? { mediaContentType: value.imageType } : {}) } : null}
                    onChange={(next) => setChoice(index, valueIndex, (entry) => { const base = { ...entry }; delete base.imageAssetId; delete base.imageType; return next.mediaAssetId ? { ...base, imageAssetId: next.mediaAssetId, ...(next.mediaContentType ? { imageType: next.mediaContentType } : {}) } : base; })} />
                  {value.imageAssetId && <Button type="button" variant="ghost" className="justify-self-start" onClick={() => setChoice(index, valueIndex, (entry) => { const base = { ...entry }; delete base.imageAssetId; delete base.imageType; return base; })}>{pick(locale, "Remove this photo", "حذف هذه الصورة")}</Button>}
                  <p className="text-xs text-muted-foreground">{pick(locale, "When a customer picks this choice, the item window turns to this photo.", "عندما يختار العميل هذا الاختيار، تنتقل نافذة الصنف إلى هذه الصورة.")}</p>
                </div>
              )}
            </div>)}<Chips label={pick(locale, "Remove choices", "حذف الاختيارات")} selected={group.values.map((entry) => entry.value)} options={group.values.map((entry) => ({ value: entry.value, label: entry.value }))} onToggle={(value) => updateOption(index, { ...group, values: group.values.filter((entry) => entry.value !== value) })} /></div>
          )}
          <Button type="button" variant="ghost" className="justify-self-start" onClick={() => setGroups((current) => current.filter((_, position) => position !== index))}>
            {pick(locale, "Remove option", "حذف الخيار")}
          </Button>
        </div>
      ))}
      <Button type="button" variant="outline" className="min-h-11 justify-self-start" onClick={() => setGroups((current) => [...current, { id: crypto.randomUUID(), name: "", otherName: "", values: [] }])}>
        {pick(locale, "+ Add option", "+ إضافة خيار")}
      </Button>
    </div>
  );
}

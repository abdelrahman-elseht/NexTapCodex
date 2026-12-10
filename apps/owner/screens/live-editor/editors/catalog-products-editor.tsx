// Owns the catalog product editor in the live editor dialog: photo, name, price, categories, options, offer, visibility, and delete.
// Excludes catalog persistence (catalog-api.ts) and offer schedules (offers-api.ts); calls onSaved so the screen reloads the preview.
import { useEffect, useState, type KeyboardEvent } from "react";
import { Input } from "@/apps/shared/components/ui/input";
import { OwnerConflictError } from "@/apps/owner/api";
import { Button } from "@/apps/shared/components/ui/button";
import { choiceLabel, parseCatalogPriceMinor, type CatalogOption, type CatalogProduct } from "@/apps/owner/screens/catalog/catalog-model";
import { asError } from "@/apps/owner/ui";
import { pick, type Locale } from "../copy";
import type { SelectContext } from "../bridge-messages";
import { loadCatalog, saveCatalog, type CatalogState } from "./catalog-api";
import { AutoTextarea, Chips, Field, Switch } from "./controls";
import { EditorFooter } from "./editor-footer";
import { OfferFields, choiceFrom, draftFromChoice, NO_OFFER, type OfferChoice } from "./offer-fields";
import { PhotoPicker, type EditorContext } from "./photo-picker";
import { endOffer, listOffers, saveOffer, type OfferDraft, type OfferSchedule } from "./offers-api";
import { suggestCatalogTranslation } from "./catalog-translation";

type Props = { ctx: EditorContext; item: string | null; context: SelectContext | null; onSaved: () => void; onCancel: () => void };
type Loaded = { catalog: CatalogState; offers: OfferSchedule[] };
/** An option group as the form edits it: page-language text only. */
type OptionDraft = { id: string; name: string; otherName: string; values: Array<{ value: string; other: string }> };

const DESCRIPTION_MAX = 2000;

export function categorySelectionError(categoryIds: readonly string[], locale: Locale): string | null {
  return categoryIds.length ? null : pick(locale, "Choose at least one category.", "اختر فئة واحدة على الأقل.");
}

/** A new product starts in the category it was added from, only if that category exists (example sections carry sample ids). */
export function blankProduct(id: string, category: string | undefined, known: ReadonlyArray<{ id: string }>): CatalogProduct {
  const start = category && known.some((entry) => entry.id === category) ? category : undefined;
  return {
    id, productCode: `P-${id.slice(0, 8).toUpperCase()}`, title: { en: "", ar: "" }, options: [], priceMinor: null,
    visible: true, priceVisible: true, categoryIds: start ? [start] : [], imageAssetId: null,
  };
}

function optionDraftsFrom(options: CatalogOption[], locale: Locale): OptionDraft[] {
  return options.map((option) => ({
    id: option.id,
    name: option.title[locale] ?? "", otherName: option.title[locale === "en" ? "ar" : "en"] ?? "",
    values: option.values.map((value) => ({ value: choiceLabel(value, locale), other: choiceLabel(value, locale === "en" ? "ar" : "en") })).filter((value) => value.value),
  }));
}

/** Converts the form's option groups back to the stored shape; returns null when a group is incomplete. */
function optionsFrom(drafts: OptionDraft[], locale: Locale): CatalogOption[] | null {
  const options: CatalogOption[] = [];
  for (const draft of drafts) {
    const name = draft.name.trim();
    if (!name && draft.values.length === 0) continue;
    if (!name || draft.values.length === 0) return null;
    const other = locale === "en" ? "ar" : "en";
    options.push({ id: draft.id, title: { [locale]: name, ...(draft.otherName.trim() ? { [other]: draft.otherName.trim() } : {}) }, values: draft.values.map(({ value, other: translated }) => ({ [locale]: value, ...(translated.trim() ? { [other]: translated.trim() } : {}) })) });
  }
  return options;
}

export function CatalogProductsEditor({ ctx, item, context, onSaved, onCancel }: Props) {
  const { locale } = ctx;
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [productId] = useState(() => item ?? crypto.randomUUID());
  const [title, setTitle] = useState("");
  const [otherTitle, setOtherTitle] = useState("");
  const [priceText, setPriceText] = useState("");
  const [imageAssetId, setImageAssetId] = useState<string | null>(null);
  const [imageType, setImageType] = useState<"image/avif" | "image/webp" | null>(null);
  const [description, setDescription] = useState("");
  const [categoryIds, setCategoryIds] = useState<string[]>([]);
  const [options, setOptions] = useState<OptionDraft[]>([]);
  const [visible, setVisible] = useState(true);
  const [offer, setOffer] = useState<OfferChoice>(NO_OFFER);
  const [initialOffer, setInitialOffer] = useState<OfferChoice>(NO_OFFER);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([loadCatalog(ctx), listOffers(ctx)])
      .then(([catalog, offers]) => {
        if (cancelled) return;
        const existing = item ? catalog.products.find((product) => product.id === item) ?? null : null;
        const product = existing ?? blankProduct(productId, context?.category, catalog.categories);
        const existingOffer = offers.find((entry) => entry.draft.productIds.includes(product.id)) ?? null;
        const choice = choiceFrom(existingOffer, product.priceMinor);
        setLoaded({ catalog, offers });
        setTitle(product.title[locale]);
        setOtherTitle(product.title[locale === "en" ? "ar" : "en"] ?? "");
        setDescription(product.description?.[locale] ?? "");
        setPriceText(product.priceMinor === null ? "" : String(product.priceMinor / 100));
        setImageAssetId(product.imageAssetId ?? null);
        setImageType(product.imageContentType ?? null);
        setCategoryIds(product.categoryIds ?? []);
        setOptions(optionDraftsFrom(product.options, locale));
        setVisible(product.visible);
        setOffer(choice);
        setInitialOffer(choice);
      })
      .catch((reason: unknown) => { if (!cancelled) setLoadError(asError(reason).message); });
    return () => { cancelled = true; };
    // The editor loads once per opened product; the screen remounts it for another product.
  }, []);

  if (loadError) return <p role="alert" className="text-sm text-destructive">{pick(locale, "Products could not load. Close and try again.", "تعذر تحميل المنتجات. أغلق المحرر وحاول مرة أخرى.")}</p>;
  if (!loaded) return <p role="status" className="text-sm text-muted-foreground">{pick(locale, "Loading product", "جار تحميل المنتج")}</p>;

  const { catalog, offers } = loaded;
  const isNew = !catalog.products.some((product) => product.id === productId);
  const existing = catalog.products.find((product) => product.id === productId);

  function updateOption(index: number, next: OptionDraft) {
    setOptions(options.map((entry, position) => (position === index ? next : entry)));
  }

  function addChoice(index: number, event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== "Enter") return;
    event.preventDefault();
    const value = event.currentTarget.value.trim();
    const group = options[index];
    if (!group || !value) return;
    if (!group.values.some((entry) => entry.value === value) && group.values.length < 100) {
      const next = [...group.values, { value, other: "" }];
      updateOption(index, { ...group, values: next });
      void suggestCatalogTranslation(value, locale).then((other) => { if (!other) return; setOptions((current) => current.map((entry, position) => position === index ? { ...entry, values: entry.values.map((item, i) => i === next.length - 1 && !item.other ? { ...item, other } : item) } : entry)); });
    }
    event.currentTarget.value = "";
  }

  async function save() {
    const name = title.trim();
    if (!name) return setError(pick(locale, "Enter the product name.", "أدخل اسم المنتج."));
    const categoryError = categorySelectionError(categoryIds, locale);
    if (categoryError) return setError(categoryError);
    const priceMinor = parseCatalogPriceMinor(priceText);
    if (priceMinor === undefined) return setError(pick(locale, "Enter a price such as 150 or 12.50.", "أدخل سعرًا مثل 150 أو 12.50."));
    const productOptions = optionsFrom(options, locale);
    if (!productOptions) return setError(pick(locale, "Each option needs a name and at least one choice.", "يحتاج كل خيار إلى اسم وخيار واحد على الأقل."));
    let offerDraft;
    try {
      offerDraft = draftFromChoice(offer, [productId], priceMinor, locale);
    } catch (reason) {
      return setError(asError(reason).message);
    }
    const base = existing ?? blankProduct(productId, context?.category, catalog.categories);
    const text = description.trim();
    const product: CatalogProduct = {
      ...base, title: { ...base.title, [locale]: name, [locale === "en" ? "ar" : "en"]: otherTitle.trim() }, description: { ...base.description, [locale]: text }, priceMinor, visible, categoryIds, options: productOptions, imageAssetId,
    };
    const products = isNew ? [...catalog.products, product] : catalog.products.map((entry) => (entry.id === productId ? product : entry));
    setError(null);
    try {
      await saveCatalog(ctx, catalog, { categories: catalog.categories, products });
      if (JSON.stringify(offer) !== JSON.stringify(initialOffer)) await syncOffer(offerDraft);
      onSaved();
    } catch (reason) {
      setError(reason instanceof OwnerConflictError
        ? pick(locale, "This catalog changed in another tab. Close and open the product again.", "تغير الكتالوج في تبويب آخر. أغلق المنتج وافتحه مرة أخرى.")
        : asError(reason).message);
    }
  }

  /** Applies this product's offer. A shared offer keeps its other products: this product is taken out of it first. */
  async function syncOffer(next: OfferDraft | null) {
    const current = offers.find((entry) => entry.draft.productIds.includes(productId)) ?? null;
    if (current && current.draft.productIds.length > 1) {
      await saveOffer(ctx, current, { ...current.draft, productIds: current.draft.productIds.filter((id) => id !== productId) });
      if (next) await saveOffer(ctx, null, next);
      return;
    }
    if (next === null) {
      if (current) await endOffer(ctx, current);
      return;
    }
    await saveOffer(ctx, current, next);
  }

  async function remove() {
    setError(null);
    try {
      const current = offers.find((entry) => entry.draft.productIds.includes(productId)) ?? null;
      if (current) await endOffer(ctx, current);
      await saveCatalog(ctx, catalog, { categories: catalog.categories, products: catalog.products.filter((entry) => entry.id !== productId) });
      onSaved();
    } catch (reason) {
      setError(asError(reason).message);
    }
  }

  return (
    <>
      <div className="min-h-0 flex-1 overflow-y-auto grid gap-4 px-4 py-4">
        <PhotoPicker
          ctx={ctx}
          slot="catalog"
          label={pick(locale, "Photo", "الصورة")}
          alt={title}
          image={imageAssetId ? { src: "", alt: title, mediaAssetId: imageAssetId, ...(imageType ? { mediaContentType: imageType } : {}) } : null}
          onChange={(next) => { setImageAssetId(next.mediaAssetId ?? null); setImageType(next.mediaContentType ?? null); }}
        />
        <Field id="product-name" label={pick(locale, "Name", "الاسم")}>
          <Input id="product-name" value={title} onChange={(event) => { const value = event.target.value; setTitle(value); if (!otherTitle.trim()) void suggestCatalogTranslation(value, locale).then((translation) => { if (translation) setOtherTitle((current) => current.trim() ? current : translation); }); }} className="min-h-11" />
          <Input aria-label={pick(locale, "Arabic name", "الاسم بالإنجليزية")} value={otherTitle} placeholder={pick(locale, "Arabic suggestion", "اقتراح بالإنجليزية")} onChange={(event) => setOtherTitle(event.target.value)} className="min-h-11" />
        </Field>
        <Field id="product-description" label={pick(locale, "Description", "الوصف")} hint={pick(locale, "Optional. Shown when a customer opens the product.", "اختياري. يظهر عندما يفتح العميل المنتج.")}>
          <AutoTextarea id="product-description" rows={3} maxLength={DESCRIPTION_MAX} value={description} onChange={(event) => setDescription(event.target.value)} />
        </Field>
        <Field id="product-price" label={pick(locale, "Price (EGP)", "السعر (ج.م)")} hint={pick(locale, "Leave empty to hide the price.", "اتركه فارغًا لإخفاء السعر.")}>
          <Input id="product-price" inputMode="decimal" value={priceText} onChange={(event) => setPriceText(event.target.value.replace(/[^\d.]/g, ""))} className="min-h-11 text-lg tabular-nums" />
        </Field>
        <Chips
          label={pick(locale, "Categories", "الفئات")}
          selected={categoryIds}
          options={catalog.categories.map((category) => ({ value: category.id, label: category.title[locale] || category.id }))}
          onToggle={(id) => setCategoryIds(categoryIds.includes(id) ? categoryIds.filter((entry) => entry !== id) : [...categoryIds, id])}
        />
        {categorySelectionError(categoryIds, locale) && <p role="status" className="text-sm text-destructive">{pick(locale, "Choose at least one category before saving.", "اختر فئة واحدة على الأقل قبل الحفظ.")}</p>}
        <div className="grid gap-3">
          <p className="text-sm font-medium">{pick(locale, "Options", "الخيارات")}</p>
          {options.map((group, index) => (
            <div key={group.id} className="grid gap-3 rounded-lg border p-3">
              <Field id={`option-name-${index}`} label={pick(locale, "Option name", "اسم الخيار")}>
                <Input id={`option-name-${index}`} value={group.name} placeholder={pick(locale, "e.g. Milk", "مثال: الحليب")} onChange={(event) => { const value = event.target.value; updateOption(index, { ...group, name: value }); if (!group.otherName.trim()) void suggestCatalogTranslation(value, locale).then((otherName) => { if (otherName) setOptions((current) => current.map((entry, position) => position === index && !entry.otherName.trim() ? { ...entry, otherName } : entry)); }); }} className="min-h-11" />
                <Input aria-label={pick(locale, "Other language option name", "اسم الخيار باللغة الأخرى")} value={group.otherName} onChange={(event) => updateOption(index, { ...group, otherName: event.target.value })} className="mt-2 min-h-11" />
              </Field>
              <Field id={`option-choice-${index}`} label={pick(locale, "Choices", "الاختيارات")} hint={pick(locale, "Type a choice and press Enter. Tap a choice to remove it.", "اكتب اختيارًا واضغط Enter. اضغط على الاختيار لحذفه.")}>
                <Input id={`option-choice-${index}`} placeholder={pick(locale, "e.g. Oat", "مثال: شوفان")} onKeyDown={(event) => addChoice(index, event)} className="min-h-11" />
              </Field>
              {group.values.length > 0 && (
                <div className="grid gap-2">{group.values.map((value, valueIndex) => <div key={`${value.value}-${valueIndex}`} className="grid gap-2"><Input aria-label={pick(locale, "Choice", "الخيار")} value={value.value} onChange={(event) => updateOption(index, { ...group, values: group.values.map((entry, i) => i === valueIndex ? { ...entry, value: event.target.value } : entry) })} /><Input aria-label={pick(locale, "Choice in other language", "الخيار باللغة الأخرى")} value={value.other} onChange={(event) => updateOption(index, { ...group, values: group.values.map((entry, i) => i === valueIndex ? { ...entry, other: event.target.value } : entry) })} /></div>)}<Chips label={pick(locale, "Remove choices", "حذف الاختيارات")} selected={group.values.map((entry) => entry.value)} options={group.values.map((entry) => ({ value: entry.value, label: entry.value }))} onToggle={(value) => updateOption(index, { ...group, values: group.values.filter((entry) => entry.value !== value) })} /></div>
              )}
              <Button type="button" variant="ghost" className="justify-self-start" onClick={() => setOptions(options.filter((_, position) => position !== index))}>
                {pick(locale, "Remove option", "حذف الخيار")}
              </Button>
            </div>
          ))}
          <Button type="button" variant="outline" className="min-h-11 justify-self-start" onClick={() => setOptions([...options, { id: crypto.randomUUID(), name: "", otherName: "", values: [] }])}>
            {pick(locale, "+ Add option", "+ إضافة خيار")}
          </Button>
        </div>
        <OfferFields locale={locale} value={offer} onChange={setOffer} />
        <Switch checked={visible} onCheckedChange={setVisible} label={pick(locale, "Show on the page", "إظهار في الصفحة")} />
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      </div>
      <EditorFooter
        locale={locale}
        error={null}
        canDelete={!isNew}
        onCancel={onCancel}
        onDone={() => void save()}
        onDelete={() => void remove()}
      />
    </>
  );
}

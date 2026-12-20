// Owns the catalog product editor in the live editor dialog: photo, name, price, categories, options, offer (with its dates),
// visibility, a size chart for clothing (size-chart-editor.tsx), Sold out today (sold-out-switch.tsx, saved at once), and delete.
// Excludes catalog persistence (catalog-api.ts) and offer schedules (offers-api.ts); calls onSaved so the screen reloads the preview.
import { useEffect, useState } from "react";
import { Input } from "@/apps/shared/components/ui/input";
import { OwnerConflictError } from "@/apps/owner/api";
import { parseCatalogPriceMinor, type CatalogDetails, type CatalogProduct } from "@/apps/owner/screens/catalog/catalog-model";
import { asError } from "@/apps/owner/ui";
import { pick, type Locale } from "../copy";
import type { SelectContext } from "../bridge-messages";
import { loadCatalog, saveCatalog, type CatalogState } from "./catalog-api";
import { AutoTextarea, Chips, Field, SwitchRow } from "./controls";
import { EditorFooter } from "./editor-footer";
import { currencyLabel } from "./currency";
import { OfferFields, choiceFrom, draftFromChoice, windowFromChoice, NO_OFFER, type OfferChoice } from "./offer-fields";
import { PhotoPicker, type EditorContext } from "./photo-picker";
import { endOffer, listOffers, saveOffer, type OfferDraft, type OfferSchedule, type OfferWindow } from "./offers-api";
import { suggestCatalogTranslation } from "./catalog-translation";
import { OptionGroupsEditor, optionDraftsFrom, optionsFrom, type OptionDraft } from "./option-groups-editor";
import { ProductTagsPicker } from "./product-tags-picker";
import { SoldOutSwitch } from "./sold-out-switch";
import { SizeChartEditor, sizeChartProblem } from "./size-chart-editor";
import type { SizeChart } from "@/workers/phase1-foundation/src/domain/size-chart";
import { productTagsFrom, withProductTags, type ProductTag } from "./product-tags";
import { decimalText } from "@/apps/owner/number-text";
import { removeFreshUploads, unusedFreshUploads } from "../fresh-uploads";

type Props = { ctx: EditorContext; item: string | null; context: SelectContext | null; onSaved: () => void; onCancel: () => void };
type Loaded = { catalog: CatalogState; offers: OfferSchedule[] };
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

/** What deleting a product also touches: its own item offer (ended with it), checkout offers that name it, and other
 * products that offer it as a choice. Null when nothing else uses it. */
export function productDeleteWarning(productId: string, products: ReadonlyArray<CatalogProduct>, orderDeals: EditorContext["orderDeals"],
  hasItemOffer: boolean, locale: Locale): string | null {
  const deals = (orderDeals ?? []).filter((deal) => deal.productIds?.includes(productId) || deal.freeIds?.includes(productId)).length;
  const hosts = products.filter((product) => product.id !== productId && product.options.some((group) =>
    group.values.some((choice) => typeof choice === "object" && "productId" in choice && choice.productId === productId)));
  const names = hosts.slice(0, 3).map((product) => product.title[locale] || product.title.en || product.title.ar).join(locale === "ar" ? "، " : ", ")
    + (hosts.length > 3 ? (locale === "ar" ? ` و${hosts.length - 3} غيرها` : ` and ${hosts.length - 3} more`) : "");
  const lines = [
    hasItemOffer ? pick(locale, "Its offer ends too.", "سينتهي عرضه أيضًا.") : "",
    deals ? pick(locale, `${deals === 1 ? "A checkout offer names" : `${deals} checkout offers name`} it and will skip it.`, `${deals === 1 ? "عرض على الطلب يذكره" : `${deals} عروض على الطلب تذكره`} وسيتجاوزه.`) : "",
    hosts.length ? pick(locale, `It's a choice on ${names}, which will no longer show it.`, `هو اختيار في ${names}، ولن يظهر فيه بعد الآن.`) : "",
  ].filter(Boolean);
  return lines.length ? lines.join(" ") : null;
}

export function CatalogProductsEditor({ ctx, item, context, onSaved, onCancel }: Props) {
  const { locale } = ctx;
  const unit = currencyLabel(ctx.currency, locale);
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
  const [tags, setTags] = useState<ProductTag[]>([]);
  const [sizeChart, setSizeChart] = useState<SizeChart | null>(null);
  // the guest's countdown (owner, Dec 20): whole minutes, empty for none
  const [prepText, setPrepText] = useState("");
  const [chartShared, setChartShared] = useState(false);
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
        setTags(productTagsFrom(product.details));
        setSizeChart(product.details?.sizeChart ?? null);
        setPrepText(product.details?.prepMinutes ? String(product.details.prepMinutes) : "");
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

  async function save() {
    const name = title.trim();
    if (!name) return setError(pick(locale, "Enter the product name.", "أدخل اسم المنتج."));
    const categoryError = categorySelectionError(categoryIds, locale);
    if (categoryError) return setError(categoryError);
    const priceMinor = parseCatalogPriceMinor(priceText);
    if (priceMinor === undefined) return setError(pick(locale, "Enter a price such as 150 or 12.50.", "أدخل سعرًا مثل 150 أو 12.50."));
    const productOptions = optionsFrom(options, locale);
    if (!productOptions) return setError(pick(locale, "Each option needs a name and at least one choice.", "يحتاج كل خيار إلى اسم وخيار واحد على الأقل."));
    const chartProblem = sizeChartProblem(sizeChart, locale);
    if (chartProblem) return setError(chartProblem);
    const prep = prepText.trim() ? Number(prepText.trim()) : null;
    if (prep !== null && (!Number.isInteger(prep) || prep < 1 || prep > 120)) return setError(pick(locale, "Enter the preparation time in whole minutes, from 1 to 120.", "أدخل وقت التحضير بالدقائق، من 1 إلى 120."));
    let offerDraft;
    let offerWindow: Partial<OfferWindow> = {};
    try {
      offerDraft = draftFromChoice(offer, [productId], priceMinor, locale);
      if (offerDraft) offerWindow = windowFromChoice(offer, new Date(), locale);
    } catch (reason) {
      return setError(asError(reason).message);
    }
    const base = existing ?? blankProduct(productId, context?.category, catalog.categories);
    const text = description.trim();
    const product: CatalogProduct = {
      ...base, title: { ...base.title, [locale]: name, [locale === "en" ? "ar" : "en"]: otherTitle.trim() }, description: { ...base.description, [locale]: text }, priceMinor, visible, categoryIds, options: productOptions, imageAssetId,
      details: withPrepMinutes(withSizeChart(withProductTags(base.details, tags), sizeChart), prep),
    };
    const edited = isNew ? [...catalog.products, product] : catalog.products.map((entry) => (entry.id === productId ? product : entry));
    // "Use this chart on all products in the same categories": every product sharing a category gets the same chart
    const products = chartShared && sizeChart
      ? edited.map((entry) => (entry.id !== productId && (entry.categoryIds ?? []).some((id) => categoryIds.includes(id))
        ? { ...entry, details: withSizeChart(entry.details, sizeChart) } : entry))
      : edited;
    setError(null);
    try {
      await saveCatalog(ctx, catalog, { categories: catalog.categories, products });
      if (JSON.stringify(offer) !== JSON.stringify(initialOffer)) await syncOffer(offerDraft, offerWindow);
      onSaved();
    } catch (reason) {
      const overLimit = reason instanceof OwnerConflictError && reason.code === "image_count_limit_exceeded";
      // A photo uploaded for this item that the refused save would have used: don't leave it stored and unused.
      if (overLimit && imageAssetId && imageAssetId !== existing?.imageAssetId) void removeFreshUploads(ctx.businessId, ctx.pageId, unusedFreshUploads(imageAssetId, ""));
      if (overLimit) setImageAssetId(existing?.imageAssetId ?? null);
      setError(overLimit
        ? pick(locale, "You've reached the photo limit for your plan, so this photo wasn't added. Remove a photo first, or ask NexTap about a bigger plan.", "وصلت إلى حد الصور في باقتك، لذلك لم تُضف هذه الصورة. احذف صورة أولًا أو اسأل NexTap عن باقة أكبر.")
        : reason instanceof OwnerConflictError && reason.code === "schedule_overlap"
        ? pick(locale, "The item is saved, but another offer already covers it at these times. Change the dates or end the other offer.", "تم حفظ المنتج، لكن عرضًا آخر يشمله في هذه الأوقات. غيّر التواريخ أو أنهِ العرض الآخر.")
        : reason instanceof OwnerConflictError
        ? pick(locale, "This catalog changed in another tab. Close and open the product again.", "تغير الكتالوج في تبويب آخر. أغلق المنتج وافتحه مرة أخرى.")
        : asError(reason).message);
    }
  }

  /** Applies this product's offer. A shared offer keeps its other products: this product is taken out of it first. */
  async function syncOffer(next: OfferDraft | null, timing: Partial<OfferWindow>) {
    const current = offers.find((entry) => entry.draft.productIds.includes(productId)) ?? null;
    if (current && current.draft.productIds.length > 1) {
      await saveOffer(ctx, current, { ...current.draft, productIds: current.draft.productIds.filter((id) => id !== productId) });
      if (next) await saveOffer(ctx, null, next, timing);
      return;
    }
    if (next === null) {
      if (current) await endOffer(ctx, current);
      return;
    }
    await saveOffer(ctx, current, next, timing);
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
        <Field id="product-price" label={pick(locale, `Price (${unit})`, `السعر (${unit})`)} hint={pick(locale, "Leave empty to hide the price.", "اتركه فارغًا لإخفاء السعر.")}>
          <Input id="product-price" inputMode="decimal" value={priceText} onChange={(event) => setPriceText(decimalText(event.target.value))} className="min-h-11 text-lg tabular-nums" />
        </Field>
        <Chips
          label={pick(locale, "Categories", "الفئات")}
          selected={categoryIds}
          options={catalog.categories.map((category) => ({ value: category.id, label: category.title[locale] || category.id }))}
          onToggle={(id) => setCategoryIds(categoryIds.includes(id) ? categoryIds.filter((entry) => entry !== id) : [...categoryIds, id])}
        />
        {categorySelectionError(categoryIds, locale) && <p role="status" className="text-sm text-destructive">{pick(locale, "Choose at least one category before saving.", "اختر فئة واحدة على الأقل قبل الحفظ.")}</p>}
        <Field id="product-prep" label={pick(locale, "Preparation time (minutes)", "وقت التحضير (بالدقائق)")}
          hint={pick(locale, "Optional. After you confirm an order, the customer sees a countdown: the longest time in the order plus your extra minutes.",
            "اختياري. بعد تأكيد الطلب يرى العميل عدًّا تنازليًا: أطول وقت في الطلب مع الدقائق الإضافية التي تحددها.")}>
          <Input id="product-prep" inputMode="numeric" value={prepText} onChange={(event) => setPrepText(event.target.value.replace(/[^\d\u0660-\u0669]/g, "").replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660)).slice(0, 3))} className="min-h-11 tabular-nums" />
        </Field>
        <ProductTagsPicker locale={locale} tags={tags} onChange={setTags} />
        {(ctx.presetId === "clothing" || sizeChart) && (
          <SizeChartEditor locale={locale} chart={sizeChart} onChange={setSizeChart} shared={chartShared} onShared={setChartShared} />
        )}
        <OptionGroupsEditor locale={locale} groups={options} setGroups={setOptions} items={catalog.products} excludeId={productId} photoCtx={ctx} />
        <OfferFields locale={locale} unit={unit} value={offer} onChange={setOffer} dates />
        <SwitchRow checked={visible} onCheckedChange={setVisible} label={pick(locale, "Show on the page", "إظهار في الصفحة")} />
        {!isNew && <SoldOutSwitch businessId={ctx.businessId} pageId={ctx.pageId} productId={productId} until={existing?.soldOutUntilUtc} locale={locale} />}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      </div>
      <EditorFooter
        locale={locale}
        error={null}
        canDelete={!isNew}
        onCancel={onCancel}
        onDone={() => void save()}
        onDelete={() => void remove()}
        deleteWarning={productDeleteWarning(productId, catalog.products, ctx.orderDeals,
          offers.some((entry) => entry.draft.productIds.includes(productId)), locale)}
      />
    </>
  );
}

/** The product's details with its size chart set, or taken off (as withProductTags does for tags). */
function withSizeChart(details: CatalogDetails | undefined, chart: SizeChart | null): CatalogDetails {
  const next: CatalogDetails = { ...(details ?? {}) };
  if (chart) next.sizeChart = chart;
  else delete next.sizeChart;
  return next;
}

/** The product's details with its preparation time set, or taken off. */
function withPrepMinutes(details: CatalogDetails, minutes: number | null): CatalogDetails {
  const next: CatalogDetails = { ...details };
  if (minutes) next.prepMinutes = minutes;
  else delete next.prepMinutes;
  return next;
}

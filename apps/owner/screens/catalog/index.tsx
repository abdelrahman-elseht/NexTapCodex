// Owns catalog loading, revision-fenced writes, add-product compatibility, and editor composition.
import { useEffect, useRef, useState, type FormEvent } from "react";
import { EmptyState, ErrorState, LoadingState } from "@/apps/shared/data-state";
import { Button } from "@/apps/shared/components/ui/button";
import { Input } from "@/apps/shared/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/apps/shared/components/ui/select";
import { ownerBusinessRequest, ownerGet, ownerPost, ownerPut } from "../../api";
import { asError, Frame, labels, PageHeader } from "../../ui";
import { FeatureGate } from "../../plan-features";
import type { ContextProps } from "../../types";
import { CategoriesPanel } from "./categories-panel";
import { addSuggestedFieldRequest, duplicateProduct, parseCatalogPriceMinor, reorder, saveCatalogDraftRequest, pageLanguageOfDraft, validateCatalogDraft, validateOwnerCatalog, type CatalogDraft, type CatalogProduct, type CustomField, type Locale, type OptionGroup } from "./catalog-model";
import { ProductCard } from "./product-card";
import { SuggestedFields, type FieldSuggestion } from "./suggested-fields";
import { decimalText } from "@/apps/owner/number-text";
import { createSingleRun, PublishingLabel } from "../../publish-feedback";
import { catalogPublishOutcome, CatalogPublishStatus, type CatalogPublishAnswer, type CatalogPublishOutcome } from "./publish-status";

type CatalogResponse = CatalogDraft & { revision: number };
type Definitions = { customFields: CustomField[]; optionGroups: OptionGroup[] };
const emptyDefinitions: Definitions = { customFields: [], optionGroups: [] };
const text = (locale: Locale, en: string, ar: string) => locale === "en" ? en : ar;
/** What a publish would send, to tell whether the screen holds newer changes. "Sold out today" saves by itself, so it is left out. */
const draftContent = (catalog: CatalogDraft) => JSON.stringify([catalog.categories, catalog.products], (key, value: unknown) => key === "soldOutUntilUtc" ? undefined : value);

/** The menu comes with tier 2; on tier 1 the screen says so instead of loading what the Worker refuses. */
export default function Catalog(props: ContextProps) {
  return <FeatureGate businessId={props.businessId} feature="catalog" locale={props.locale} page="owner-catalog" title={labels[props.locale].catalog}>
    <CatalogEditor {...props} /></FeatureGate>;
}

function CatalogEditor({ businessId, pageId, locale }: ContextProps) {
  const [catalog, setCatalog] = useState<CatalogResponse | null>(null);
  const [definitions, setDefinitions] = useState<Definitions>(emptyDefinitions);
  const [suggestions, setSuggestions] = useState<FieldSuggestion[]>([]);
  const [pageLanguage, setPageLanguage] = useState<Locale | undefined>(undefined);
  const [newProduct, setNewProduct] = useState({ code: "", titleEn: "", titleAr: "", price: "", categoryId: "" });
  const [error, setError] = useState<Error | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
  const [publishing, setPublishing] = useState(false);
  const [publishOutcome, setPublishOutcome] = useState<CatalogPublishOutcome | null>(null);
  const [publishOnce] = useState(createSingleRun);
  const savedContent = useRef("");
  const noticeRef = useRef<HTMLParagraphElement>(null);
  const [blockedSave, setBlockedSave] = useState(0);
  useEffect(() => { if (blockedSave) noticeRef.current?.scrollIntoView?.({ block: "center", behavior: "smooth" }); }, [blockedSave]);
  const [validationErrors, setValidationErrors] = useState<Record<string, string>>({});

  async function load() {
    setLoading(true); setError(null); setPublishOutcome(null);
    try {
      const [value, defs, page, presetList] = await Promise.all([
        ownerGet<CatalogResponse>(businessId, pageId, "/catalog"),
        ownerGet<Definitions>(businessId, pageId, "/catalog/definitions"),
        ownerGet<{ businessTypePresetId?: string; sections?: Array<{ kind?: string; content?: { language?: unknown } }> }>(businessId, pageId, "/draft"),
        ownerBusinessRequest<{ presets: Array<{ id: string; fieldSuggestions: FieldSuggestion[] }> }>(businessId, "/business-type-presets"),
      ]);
      savedContent.current = draftContent(value);
      setCatalog(value); setDefinitions(defs); setPageLanguage(pageLanguageOfDraft(page));
      setSuggestions(presetList.presets.find((preset) => preset.id === page.businessTypePresetId)?.fieldSuggestions ?? []);
    } catch (reason) { setError(asError(reason)); }
    finally { setLoading(false); }
  }
  useEffect(() => { void load(); }, [businessId, pageId]);

  async function publish() {
    if (!catalog) return;
    await publishOnce(async () => {
      setPublishing(true); setNotice(""); setPublishOutcome(null);
      setPublishOutcome(await catalogPublishOutcome(() => ownerPost<CatalogPublishAnswer>(businessId, pageId, "/catalog/publish", { expectedRevision: catalog.revision }), savedContent.current));
      setPublishing(false);
    });
  }

  async function saveDraft(next: CatalogResponse, focusProductId?: string): Promise<boolean> {
    const issues = validateCatalogDraft(next, locale, pageLanguage);
    setValidationErrors(issues);
    // Said where the owner looks: the marked fields can sit in a closed product far from the button pressed (browser test 2026-12-21, Save categories on an Arabic page).
    const blocked = new Set(Object.keys(issues).map((key) => key.split(":")[0])).size;
    if (blocked) { setNotice(text(locale, `Nothing was saved: ${blocked} product(s) need a fix first. They are open and marked in red.`, `متحفظش حاجة: ${blocked} منتج محتاج تعديل الأول. مفتوحين ومعلّمين بالأحمر.`)); setBlockedSave((count) => count + 1); return false; }
    const invalidCustomField = validateOwnerCatalog(next, definitions, locale);
    if (invalidCustomField) { setNotice(invalidCustomField); return false; }
    setSaving(true); setNotice(""); setPublishOutcome(null);
    try {
      const result = await saveCatalogDraftRequest<CatalogResponse>((path, body) => ownerPut(businessId, pageId, path, body), catalog?.revision ?? 0, next);
      savedContent.current = draftContent(result);
      setCatalog(result); setNotice(text(locale, "Catalog draft saved.", "تم حفظ مسودة الكتالوج."));
      if (focusProductId) setValidationErrors({});
      return true;
    } catch (reason) { setNotice(asError(reason).message); }
    finally { setSaving(false); }
    return false;
  }

  async function createProduct(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!catalog) return;
    const priceMinor = parseCatalogPriceMinor(newProduct.price);
    if (!newProduct.code.trim() || !newProduct.titleEn.trim() || !newProduct.titleAr.trim() || priceMinor === undefined) {
      setNotice(text(locale, "Enter a code and both titles; price must be a non-negative amount.", "أدخل الرمز والعنوانين، ويجب أن يكون السعر صفرًا أو أكثر.")); return;
    }
    // Customers only see products inside a category, so a new product goes into the chosen one (the first category by default).
    const categoryId = catalog.categories.some((category) => category.id === newProduct.categoryId) ? newProduct.categoryId : catalog.categories[0]?.id;
    const product: CatalogProduct = { id: crypto.randomUUID(), productCode: newProduct.code.trim(), title: { en: newProduct.titleEn.trim(), ar: newProduct.titleAr.trim() }, options: [], priceMinor, visible: true, priceVisible: priceMinor !== null, categoryIds: categoryId ? [categoryId] : [], customFields: {} };
    if (await saveDraft({ ...catalog, products: [...catalog.products, product] })) {
      setNewProduct({ code: "", titleEn: "", titleAr: "", price: "", categoryId: newProduct.categoryId });
      setNotice(text(locale, "Product added to the catalog draft", "تمت إضافة المنتج إلى مسودة الكتالوج"));
    }
  }

  async function addSuggestedField(suggestion: FieldSuggestion) {
    if (definitions.customFields.some((field) => field.fieldKey === suggestion.fieldKey)) return;
    setSaving(true);
    try {
      const field = await addSuggestedFieldRequest((path, body) => ownerPut(businessId, pageId, path, body), suggestion);
      setDefinitions((current) => ({ ...current, customFields: [...current.customFields, field] }));
      setNotice(text(locale, "Field added.", "تمت إضافة الحقل."));
    } catch (reason) { setNotice(asError(reason).message); }
    finally { setSaving(false); }
  }

  const products = catalog?.products ?? [];
  return <div data-testid="owner-main" data-page="owner-catalog">
    <PageHeader title={labels[locale].catalog} help={{ topic: "sold-out", locale }} description={text(locale, "Add and change what you sell. Tap Publish products so customers see your changes.", "أضف ما تبيعه وغيّره. اضغط نشر المنتجات ليرى العملاء تغييراتك.")} actions={<Button type="button" size="touch" onClick={() => void publish()} disabled={!catalog || saving || publishing} aria-busy={publishing}>{publishing ? <PublishingLabel locale={locale} /> : text(locale, "Publish products", "نشر المنتجات")}</Button>} />
    <CatalogPublishStatus businessId={businessId} pageId={pageId} locale={locale} publishing={publishing} outcome={publishOutcome} newerChanges={publishOutcome !== null && "sent" in publishOutcome && catalog !== null && draftContent(catalog) !== publishOutcome.sent} />
    {notice && <p ref={noticeRef} role="status" className="mb-3 text-sm">{notice}</p>}
    {loading ? <LoadingState label={locale === "ar" ? "جارٍ تحميل الكتالوج" : "Loading catalog"} /> : error ? <ErrorState error={{ code: "catalog_load_failed", message: error.message }} onRetry={() => void load()} /> : <div className="grid gap-4">
      <Frame title={`${text(locale, "Products", "المنتجات")} · ${products.length}`}>
        {products.length ? <div className="grid gap-2" data-quick-action="sold-out">{products.map((product, index) => <ProductCard key={product.id} businessId={businessId} pageId={pageId} product={product} index={index} count={products.length} categories={catalog!.categories} fields={definitions.customFields} optionGroups={definitions.optionGroups} locale={locale} errors={validationErrors} saving={saving}
          onChange={(updated) => setCatalog((current) => {
            if (!current) return current;
            const next = { ...current, products: current.products.map((item) => item.id === updated.id ? updated : item) };
            setValidationErrors(validateCatalogDraft(next, locale, pageLanguage));
            return next;
          })}
          onSave={() => void saveDraft(catalog!, product.id)}
          onDuplicate={() => { const copy = duplicateProduct(product, new Set(catalog!.products.map((item) => item.productCode))); void saveDraft({ ...catalog!, products: [...catalog!.products.slice(0, index + 1), copy, ...catalog!.products.slice(index + 1)] }); }}
          onDelete={() => { void saveDraft({ ...catalog!, products: catalog!.products.filter((item) => item.id !== product.id) }); }}
          onMove={(offset) => { void saveDraft({ ...catalog!, products: reorder(catalog!.products, index, offset) }); }} />)}</div>
          : <EmptyState title={text(locale, "No products in this catalog", "لا توجد منتجات في هذا الكتالوج")} description={text(locale, "Add the first product to this page’s catalog.", "أضف المنتج الأول إلى كتالوج هذه الصفحة.")} />}
      </Frame>
      <Frame title={text(locale, "Add product", "إضافة منتج")}>
        <form aria-label={text(locale, "Add product", "إضافة منتج")} data-quick-action="add-product" className="grid gap-3 sm:grid-cols-2" onSubmit={(event) => void createProduct(event)}>
          <label className="grid gap-1 text-sm">{text(locale, "Product code", "رمز المنتج")}<Input required maxLength={80} value={newProduct.code} onChange={(event) => setNewProduct({ ...newProduct, code: event.target.value })} /></label>
          <label className="grid gap-1 text-sm">{text(locale, "Price (optional)", "السعر (اختياري)")}<Input inputMode="decimal" value={newProduct.price} onChange={(event) => setNewProduct({ ...newProduct, price: decimalText(event.target.value) })} /></label>
          <label className="grid gap-1 text-sm">{text(locale, "English title", "العنوان بالإنجليزية")}<Input required maxLength={200} value={newProduct.titleEn} onChange={(event) => setNewProduct({ ...newProduct, titleEn: event.target.value })} /></label>
          <label className="grid gap-1 text-sm">{text(locale, "Arabic title", "العنوان بالعربية")}<Input required maxLength={200} dir="rtl" value={newProduct.titleAr} onChange={(event) => setNewProduct({ ...newProduct, titleAr: event.target.value })} /></label>
          {catalog && (catalog.categories.length ? <label className="grid gap-1 text-sm sm:col-span-2">{text(locale, "Category", "الفئة")}
            <Select items={Object.fromEntries(catalog.categories.map((category) => [category.id, category.title[locale] || category.title.en || category.id]))} value={catalog.categories.some((category) => category.id === newProduct.categoryId) ? newProduct.categoryId : catalog.categories[0]!.id} onValueChange={(value) => setNewProduct({ ...newProduct, categoryId: value ?? "" })}>
              <SelectTrigger aria-label={text(locale, "Category", "الفئة")} className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>{catalog.categories.map((category) => <SelectItem key={category.id} value={category.id}>{category.title[locale] || category.title.en || category.id}</SelectItem>)}</SelectContent>
            </Select>
          </label> : <p role="note" className="text-sm text-muted-foreground sm:col-span-2">{text(locale, "Customers only see products that are in a category. Add a category below first.", "العملاء يرون المنتجات الموجودة داخل فئة فقط. أضف فئة بالأسفل أولًا.")}</p>)}
          <Button type="submit" disabled={saving} className="sm:col-span-2">{saving ? text(locale, "Adding…", "جارٍ الإضافة…") : text(locale, "Add product", "إضافة منتج")}</Button>
        </form>
      </Frame>
      {catalog && <>
        <CategoriesPanel businessId={businessId} pageId={pageId} categories={catalog.categories} products={products} locale={locale} saving={saving} onChange={(categories) => setCatalog((current) => current ? { ...current, categories } : current)} onSave={() => void saveDraft(catalog)} />
        <SuggestedFields suggestions={suggestions} fields={definitions.customFields} locale={locale} saving={saving} onAdd={(suggestion) => void addSuggestedField(suggestion)} />
      </>}
    </div>}
  </div>;
}

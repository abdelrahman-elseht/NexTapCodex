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
import { addSuggestedFieldRequest, duplicateProduct, notOnGuestMenu, parseCatalogPriceMinor, reorder, saveCatalogDraftRequest, pageLanguageOfDraft, validateCatalogDraft, validateOwnerCatalog, type CatalogDraft, type CatalogProduct, type CustomField, type Locale, type OptionGroup } from "./catalog-model";
import { ProductCard } from "./product-card";
import { content, keepTypedSince, sendDraft, useProductSaves } from "./save-changes";
import { LeaveGuard } from "../../leave-guard";
import { SuggestedFields, type FieldSuggestion } from "./suggested-fields";
import { plainDigits, priceProblem } from "@/apps/owner/number-text";
import { createSingleRun, PublishingLabel } from "../../publish-feedback";
import { catalogPublishOutcome, CatalogPublishStatus, type CatalogPublishAnswer, type CatalogPublishOutcome } from "./publish-status";
import { arCount } from "@/apps/shared/plural";

type CatalogResponse = CatalogDraft & { revision: number; publishedRevision?: number };
type Definitions = { customFields: CustomField[]; optionGroups: OptionGroup[] };
/** "published" only once the Worker confirms the guest page shows the new menu; "sent" while the guest copies still wait;
 *  "offline" when the page itself was never published, so guests see nothing yet. */
type PublishState = "idle" | "publishing" | "published" | "sent" | "offline" | "failed";
type PageDraft = { publishedRevision?: number | null };
/** What the lessons read from the Publish button for each way a publish ends (publish-status.tsx). */
const publishStates = { live: "published", delayed: "sent", not_published: "offline", failed: "failed", unconfirmed: "failed" } as const;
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
  // For the lessons: what "Add product" did, and what the last Duplicate, Delete or Up/Down did (they save at once, and
  // their button can be gone by then).
  const [added, setAdded] = useState("idle");
  const [listed, setListed] = useState({ of: "catalog.product.duplicate", state: "idle" });
  const [notice, setNotice] = useState("");
  const [publishing, setPublishing] = useState(false);
  const [publishOutcome, setPublishOutcome] = useState<CatalogPublishOutcome | null>(null);
  const [publishOnce] = useState(createSingleRun);
  const savedContent = useRef("");
  // What the server holds, and a category name typed but not added: leaving asks while the screen holds more than that.
  const storedContent = useRef("");
  const categoryTyped = useRef(false);
  // Products with a number box that holds something else (product-card.tsx).
  const badNumbers = useRef(new Set<string>());
  const noticeRef = useRef<HTMLParagraphElement>(null);
  const [blockedSave, setBlockedSave] = useState(0);
  useEffect(() => { if (blockedSave) noticeRef.current?.scrollIntoView?.({ block: "center", behavior: "smooth" }); }, [blockedSave]);
  const [validationErrors, setValidationErrors] = useState<Record<string, string>>({});
  const saves = useProductSaves();
  // The answer belongs to the catalog it was pressed on: any change after it reads as idle again.
  const [publication, setPublication] = useState<{ state: PublishState; of: CatalogResponse | null }>({ state: "idle", of: null });
  const unpublishedPage = useRef(false);
  // For the delete question: the draft as the server has it, and the products guests certainly do not see. One that is
  // not listed may be on their menu.
  const storedProducts = useRef<CatalogProduct[]>([]);
  const unseen = useRef(new Set<string>());
  const unanswered = useRef(new Set<string>());
  const publishState = publication.state === "publishing" || publication.of === catalog ? publication.state : "idle";

  async function load() {
    setLoading(true); setError(null); setPublishOutcome(null); saves.reset(); unanswered.current.clear(); badNumbers.current.clear(); categoryTyped.current = false;
    setNewProduct({ code: "", titleEn: "", titleAr: "", price: "", categoryId: "" });
    try {
      const [value, defs, page, presetList] = await Promise.all([
        ownerGet<CatalogResponse>(businessId, pageId, "/catalog"),
        ownerGet<Definitions>(businessId, pageId, "/catalog/definitions"),
        ownerGet<PageDraft & { businessTypePresetId?: string; sections?: Array<{ kind?: string; content?: { language?: unknown } }> }>(businessId, pageId, "/draft"),
        ownerBusinessRequest<{ presets: Array<{ id: string; fieldSuggestions: FieldSuggestion[] }> }>(businessId, "/business-type-presets"),
      ]);
      savedContent.current = draftContent(value); storedContent.current = content(value);
      setCatalog(value); setDefinitions(defs); setPageLanguage(pageLanguageOfDraft(page));
      unpublishedPage.current = page.publishedRevision === null;
      storedProducts.current = value.products;
      // No menu published yet: none is seen. A draft that matches the published menu shows which ones are not on it.
      unseen.current = new Set(value.publishedRevision === 0 ? value.products.map((product) => product.id)
        : value.revision === value.publishedRevision ? notOnGuestMenu(value.products) : []);
      setSuggestions(presetList.presets.find((preset) => preset.id === page.businessTypePresetId)?.fieldSuggestions ?? []);
    } catch (reason) { setError(asError(reason)); }
    finally { setLoading(false); }
  }
  useEffect(() => { void load(); }, [businessId, pageId]);

  async function publish() {
    if (!catalog) return;
    // One request at a time: a second tap sends nothing.
    await publishOnce(async () => {
      setPublishing(true); setNotice(""); setPublishOutcome(null); setPublication({ state: "publishing", of: catalog });
      const outcome = await catalogPublishOutcome(() => ownerPost<CatalogPublishAnswer>(businessId, pageId, "/catalog/publish", { expectedRevision: catalog.revision }), savedContent.current);
      if (outcome.kind !== "failed") {
        // With no answer the menu may be live, so only a product no publish would show still counts as unseen.
        const missing = notOnGuestMenu(storedProducts.current);
        if (outcome.kind !== "unconfirmed") unpublishedPage.current = outcome.kind === "not_published";
        unseen.current = new Set(outcome.kind === "unconfirmed" ? missing.filter((id) => unseen.current.has(id)) : missing);
        if (!unpublishedPage.current) saves.draftPublished();
      }
      setPublishOutcome(outcome); setPublishing(false); setPublication({ state: publishStates[outcome.kind], of: catalog });
    });
  }

  /** `refused`: a product's own Save button, which says the outcome itself, so the page's notice stays empty. */
  async function saveDraft(next: CatalogResponse, refused?: (reason: string) => void): Promise<boolean> {
    const say = refused ?? setNotice;
    const issues = validateCatalogDraft(next, locale, pageLanguage);
    // Its box already says why; the draft still holds the number from before, which must not be saved for it.
    for (const product of next.products) if (badNumbers.current.has(product.id)) issues[`${product.id}:numbers`] = "number";
    setValidationErrors(issues);
    // Said where the owner looks: the marked fields can sit in a closed product far from the button pressed (browser test 2026-12-21, Save categories on an Arabic page).
    const blocked = new Set(Object.keys(issues).map((key) => key.split(":")[0])).size;
    if (blocked) {
      say(text(locale, blocked === 1 ? "Nothing was saved: 1 product needs a fix first. It is open and marked in red." : `Nothing was saved: ${blocked} products need a fix first. They are open and marked in red.`, blocked === 1 ? "متحفظش حاجة: منتج واحد محتاج تعديل الأول. مفتوح ومعلّم بالأحمر." : `متحفظش حاجة: ${arCount(blocked, ["منتج واحد", "منتجين", "منتجات", "منتج"])} محتاجين تعديل الأول. مفتوحين ومعلّمين بالأحمر.`));
      if (refused) setNotice(""); else setBlockedSave((count) => count + 1);
      return false;
    }
    const invalidCustomField = validateOwnerCatalog(next, definitions, locale);
    if (invalidCustomField) { if (refused) setNotice(""); say(invalidCustomField); return false; }
    setSaving(true); setNotice(""); setPublishOutcome(null);
    const sentFrom = catalog!;
    try {
      const result = await sendDraft<CatalogResponse>({
        draft: next, revision: sentFrom.revision, unanswered: unanswered.current,
        changedElsewhere: text(locale, "Products changed elsewhere. Note your changes, reload, and make them again.", "المنتجات اتغيرت من مكان تاني. اكتب تعديلاتك عندك، وحدّث الصفحة، وعدّلها تاني."),
        put: (revision) => saveCatalogDraftRequest<CatalogResponse>((path, body) => ownerPut(businessId, pageId, path, body), revision, next),
        read: () => ownerGet<CatalogResponse>(businessId, pageId, "/catalog"),
      });
      // A product this save adds is on no published menu yet.
      for (const product of result.products) if (!sentFrom.products.some((before) => before.id === product.id)) unseen.current.add(product.id);
      storedProducts.current = result.products;
      savedContent.current = draftContent(result); storedContent.current = content(result);
      setCatalog((now) => keepTypedSince(result, sentFrom, now)); saves.draftSaved();
      if (refused) setValidationErrors({}); else setNotice(text(locale, "Catalog draft saved.", "تم حفظ مسودة الكتالوج."));
      return true;
    } catch (reason) { say(asError(reason).message); }
    finally { setSaving(false); }
    return false;
  }

  function changeList(of: string, products: CatalogProduct[]) {
    setListed({ of, state: "saving" });
    void saveDraft({ ...catalog!, products }).then((saved) => setListed({ of, state: saved ? "saved" : "failed" }));
  }

  async function createProduct(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!catalog) return;
    const priceMinor = parseCatalogPriceMinor(newProduct.price);
    if (!newProduct.code.trim() || !newProduct.titleEn.trim() || !newProduct.titleAr.trim() || priceMinor === undefined) {
      setNotice(text(locale, "Enter a code and both titles; price must be a non-negative amount.", "أدخل الرمز والعنوانين، ويجب أن يكون السعر صفرًا أو أكثر.")); setAdded("failed"); return;
    }
    // Customers only see products inside a category, so a new product goes into the chosen one (the first category by default).
    const categoryId = catalog.categories.some((category) => category.id === newProduct.categoryId) ? newProduct.categoryId : catalog.categories[0]?.id;
    const product: CatalogProduct = { id: crypto.randomUUID(), productCode: newProduct.code.trim(), title: { en: newProduct.titleEn.trim(), ar: newProduct.titleAr.trim() }, options: [], priceMinor, visible: true, priceVisible: priceMinor !== null, categoryIds: categoryId ? [categoryId] : [], customFields: {} };
    setAdded("saving");
    const saved = await saveDraft({ ...catalog, products: [...catalog.products, product] });
    setAdded(saved ? "saved" : "failed");
    if (saved) {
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
  const unsaved = () => catalog !== null && ([newProduct.code, newProduct.titleEn, newProduct.titleAr, newProduct.price].some((value) => value.trim())
    || categoryTyped.current || catalog.products.some((product) => badNumbers.current.has(product.id)) || content(catalog) !== storedContent.current);
  return <div data-testid="owner-main" data-page="owner-catalog">
    <LeaveGuard locale={locale} unsaved={unsaved} />
    <PageHeader title={labels[locale].catalog} help={{ topic: "sold-out", locale }} description={text(locale, "Add and change what you sell. Tap Publish products so customers see your changes.", "أضف ما تبيعه وغيّره. اضغط نشر المنتجات ليرى العملاء تغييراتك.")} actions={<Button type="button" size="touch" data-help="catalog.publish" data-help-state={publishState} onClick={() => void publish()} disabled={!catalog || saving || publishing} aria-busy={publishing}>{publishing ? <PublishingLabel locale={locale} /> : text(locale, "Publish products", "نشر المنتجات")}</Button>} />
    <span hidden data-help-report={listed.of} data-help-state={listed.state} />
    <CatalogPublishStatus businessId={businessId} pageId={pageId} locale={locale} publishing={publishing} outcome={publishOutcome} newerChanges={publishOutcome !== null && "sent" in publishOutcome && catalog !== null && draftContent(catalog) !== publishOutcome.sent} />
    {notice && <p ref={noticeRef} role="status" className="mb-3 text-sm">{notice}</p>}
    {loading ? <LoadingState label={locale === "ar" ? "جارٍ تحميل الكتالوج" : "Loading catalog"} /> : error ? <ErrorState error={{ code: "catalog_load_failed", message: error.message }} onRetry={() => void load()} /> : <div className="grid gap-4">
      <Frame title={`${text(locale, "Products", "المنتجات")} · ${products.length}`}>
        {products.length ? <div className="grid gap-2" data-quick-action="sold-out" data-help="catalog.list">{products.map((product, index) => <ProductCard key={product.id} businessId={businessId} pageId={pageId} product={product} index={index} count={products.length} categories={catalog!.categories} fields={definitions.customFields} optionGroups={definitions.optionGroups} locale={locale} errors={validationErrors} saving={saving}
          onChange={(updated) => setCatalog((current) => {
            if (!current) return current;
            const next = { ...current, products: current.products.map((item) => item.id === updated.id ? updated : item) };
            setValidationErrors(validateCatalogDraft(next, locale, pageLanguage));
            return next;
          })}
          save={saves.states[product.id]} onEdit={() => saves.edited(product.id)}
          unseenByGuests={unpublishedPage.current || unseen.current.has(product.id)}
          onBadNumber={(id, bad) => { if (bad) badNumbers.current.add(id); else badNumbers.current.delete(id); }}
          onSave={() => void saves.run(product.id, (refused) => saveDraft(catalog!, refused))}
          onDuplicate={() => { const copy = duplicateProduct(product, new Set(catalog!.products.map((item) => item.productCode))); changeList("catalog.product.duplicate", [...catalog!.products.slice(0, index + 1), copy, ...catalog!.products.slice(index + 1)]); }}
          onDelete={() => changeList("catalog.product.delete.confirm", catalog!.products.filter((item) => item.id !== product.id))}
          onMove={(offset) => changeList("catalog.product.actions", reorder(catalog!.products, index, offset))} />)}</div>
          : <div data-help="catalog.empty"><EmptyState title={text(locale, "No products in this catalog", "لا توجد منتجات في هذا الكتالوج")} description={text(locale, "Add the first product to this page’s catalog.", "أضف المنتج الأول إلى كتالوج هذه الصفحة.")} /></div>}
      </Frame>
      <Frame title={text(locale, "Add product", "إضافة منتج")}>
        <form aria-label={text(locale, "Add product", "إضافة منتج")} data-quick-action="add-product" data-help="catalog.add-product" className="grid gap-3 sm:grid-cols-2" onSubmit={(event) => void createProduct(event)}>
          <label className="grid gap-1 text-sm">{text(locale, "Product code", "رمز المنتج")}<Input data-help="catalog.add-product.code" required maxLength={80} value={newProduct.code} onChange={(event) => setNewProduct({ ...newProduct, code: event.target.value })} /></label>
          <label className="grid gap-1 text-sm">{text(locale, "Price (optional)", "السعر (اختياري)")}<Input data-help="catalog.add-product.price" inputMode="decimal" value={newProduct.price} aria-invalid={Boolean(priceProblem(newProduct.price, locale))} onChange={(event) => setNewProduct({ ...newProduct, price: plainDigits(event.target.value) })} />{priceProblem(newProduct.price, locale) && <span className="text-destructive">{priceProblem(newProduct.price, locale)}</span>}</label>
          <label className="grid gap-1 text-sm">{text(locale, "English title", "العنوان بالإنجليزية")}<Input data-help="catalog.add-product.en" required maxLength={200} value={newProduct.titleEn} onChange={(event) => setNewProduct({ ...newProduct, titleEn: event.target.value })} /></label>
          <label className="grid gap-1 text-sm">{text(locale, "Arabic title", "العنوان بالعربية")}<Input data-help="catalog.add-product.ar" required maxLength={200} dir="rtl" value={newProduct.titleAr} onChange={(event) => setNewProduct({ ...newProduct, titleAr: event.target.value })} /></label>
          {catalog && (catalog.categories.length ? <label className="grid gap-1 text-sm sm:col-span-2">{text(locale, "Category", "الفئة")}
            <Select items={Object.fromEntries(catalog.categories.map((category) => [category.id, category.title[locale] || category.title.en || category.id]))} value={catalog.categories.some((category) => category.id === newProduct.categoryId) ? newProduct.categoryId : catalog.categories[0]!.id} onValueChange={(value) => setNewProduct({ ...newProduct, categoryId: value ?? "" })}>
              <SelectTrigger aria-label={text(locale, "Category", "الفئة")} className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>{catalog.categories.map((category) => <SelectItem key={category.id} value={category.id}>{category.title[locale] || category.title.en || category.id}</SelectItem>)}</SelectContent>
            </Select>
          </label> : <p role="note" data-help="catalog.add-product.no-category" className="text-sm text-muted-foreground sm:col-span-2">{text(locale, "Customers only see products that are in a category. Add a category below first.", "العملاء يرون المنتجات الموجودة داخل فئة فقط. أضف فئة بالأسفل أولًا.")}</p>)}
          <Button type="submit" data-help="catalog.add-product.save" data-help-state={added} disabled={saving} className="sm:col-span-2">{saving ? text(locale, "Adding…", "جارٍ الإضافة…") : text(locale, "Add product", "إضافة منتج")}</Button>
        </form>
      </Frame>
      {catalog && <>
        <CategoriesPanel businessId={businessId} pageId={pageId} categories={catalog.categories} products={products} locale={locale} saving={saving} onChange={(categories) => setCatalog((current) => current ? { ...current, categories } : current)} onSave={() => saveDraft(catalog)} onPending={(typed) => { categoryTyped.current = typed; }} />
        <SuggestedFields suggestions={suggestions} fields={definitions.customFields} locale={locale} saving={saving} onAdd={(suggestion) => void addSuggestedField(suggestion)} />
      </>}
    </div>}
  </div>;
}

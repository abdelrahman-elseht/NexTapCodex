// Owns catalog loading, revision-fenced writes, add-product compatibility, what waits to be saved or published, and the
// composition of the list, a product's page, the add form and the offer sheet.
import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { ErrorState, LoadingState } from "@/apps/shared/data-state";
import { Button } from "@/apps/shared/components/ui/button";
import { ownerBusinessRequest, ownerGet, ownerPost, ownerPut } from "../../api";
import { asError, labels } from "../../ui";
import { FeatureGate } from "../../plan-features";
import type { ContextProps } from "../../types";
import { CategoriesPanel } from "./categories-panel";
import { addSuggestedFieldRequest, duplicateProduct, notOnGuestMenu, parseCatalogPriceMinor, reorder, saveCatalogDraftRequest, pageLanguageOfDraft, validateCatalogDraft, validateOwnerCatalog, type CatalogDraft, type CatalogProduct, type CustomField, type Locale, type OptionGroup } from "./catalog-model";
import { ProductCard } from "./product-card";
import { content, keepTypedSince, sendDraft, useProductSaves } from "./save-changes";
import { LeaveGuard } from "../../leave-guard";
import { SuggestedFields, type FieldSuggestion } from "./suggested-fields";
import { createSingleRun } from "../../publish-feedback";
import { catalogPublishOutcome, CatalogPublishStatus, type CatalogPublishAnswer, type CatalogPublishOutcome } from "./publish-status";
import { arCount } from "@/apps/shared/plural";
import { currencyLabel, pageCurrency } from "../live-editor/editors/currency";
import { AddProductForm, NO_NEW_PRODUCT } from "./add-product";
import { priceBoxProblem, prepBoxProblem, type Boxes } from "./boxes";
import { OfferSheet } from "./offer-sheet";
import { isOwnOffer, offerCell, waitingOffers } from "./offer-view";
import { ProductList, ProductsHeader } from "./product-list";
import { nameOf, ProductRow } from "./product-row";
import { PublishBar, waitingLine } from "./publish-bar";
import { useOffers } from "./use-offers";
import { useView } from "./use-view";

type CatalogResponse = CatalogDraft & { revision: number; publishedRevision?: number };
type Definitions = { customFields: CustomField[]; optionGroups: OptionGroup[] };
/** "published" only once the Worker confirms the guest page shows the new menu; "sent" while the guest copies still wait;
 *  "offline" when the page itself was never published, so guests see nothing yet. */
type PublishState = "idle" | "publishing" | "published" | "sent" | "offline" | "failed";
type PageDraft = { publishedRevision?: number | null };
/** The bottom button's own save state, beside each product's (save-changes.tsx). */
const LIST_SAVE = "list";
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
  const [newProduct, setNewProduct] = useState(NO_NEW_PRODUCT);
  const [currency, setCurrency] = useState(() => pageCurrency(null));
  const [query, setQuery] = useState("");
  const [tab, setTab] = useState("all");
  const [boxes, setBoxes] = useState<Record<string, Boxes>>({});
  // Products whose own page holds a number that is not one: their page stays in place, hidden, so what was typed stays.
  const [badCards, setBadCards] = useState<string[]>([]);
  // What was saved on this screen since the last publish, by name; after a reload only the server's numbers are known.
  const [changed, setChanged] = useState<string[]>([]);
  const [publishedRevision, setPublishedRevision] = useState<number | undefined>(undefined);
  const view = useView();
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
  const storedCategories = useRef<CatalogDraft["categories"]>([]);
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

  const productName = (id: string) => { const found = catalog?.products.find((product) => product.id === id); return found ? nameOf(found, locale) : id; };
  const offers = useOffers({ businessId, pageId, locale, productName, saveMenu: async () => {
    if (!catalog || !unsavedMenu()) return null;
    if (badIds().size) return text(locale, "Fix the number marked in red first.", "صلّح الرقم المعلّم بالأحمر الأول.");
    let reason = "";
    return await saveDraft(catalog, (words) => { reason = words; }) ? null : reason;
  } });

  async function load() {
    setLoading(true); setError(null); setPublishOutcome(null); saves.reset(); unanswered.current.clear(); badNumbers.current.clear(); categoryTyped.current = false;
    setNewProduct(NO_NEW_PRODUCT); setBoxes({}); setBadCards([]); setChanged([]);
    try {
      // Asked together, so they leave as one request (api-batch.ts); the offers are not needed for the menu to work.
      const [value, defs, page, presetList] = await Promise.all([
        ownerGet<CatalogResponse>(businessId, pageId, "/catalog"),
        ownerGet<Definitions>(businessId, pageId, "/catalog/definitions"),
        ownerGet<PageDraft & { businessTypePresetId?: string; sections?: Array<{ kind?: string; content?: { language?: unknown; currency?: unknown } }> }>(businessId, pageId, "/draft"),
        ownerBusinessRequest<{ presets: Array<{ id: string; fieldSuggestions: FieldSuggestion[] }> }>(businessId, "/business-type-presets"),
        offers.read(),
      ]);
      savedContent.current = draftContent(value); storedContent.current = content(value);
      setCatalog(value); setDefinitions(defs); setPageLanguage(pageLanguageOfDraft(page)); setPublishedRevision(value.publishedRevision);
      setCurrency(pageCurrency(page.sections?.find((section) => section.kind === "profile-view")?.content as { currency?: unknown } | undefined));
      unpublishedPage.current = page.publishedRevision === null;
      storedProducts.current = value.products; storedCategories.current = value.categories;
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
        if (outcome.kind !== "unconfirmed") { setPublishedRevision(catalog.revision); setChanged([]); await offers.read(); }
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
      say(text(locale, blocked === 1 ? "Nothing was saved: 1 product needs a fix first. Press its name." : `Nothing was saved: ${blocked} products need a fix first. Press each name.`, blocked === 1 ? "متحفظش حاجة: منتج واحد محتاج تعديل الأول. دوس على اسمه." : `متحفظش حاجة: ${arCount(blocked, ["منتج واحد", "منتجين", "منتجات", "منتج"])} محتاجين تعديل الأول. دوس على كل اسم.`));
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
      const before = { categories: storedCategories.current, products: storedProducts.current };
      setChanged((names) => [...new Set([...names, ...changedNames(before, result, locale)])]);
      storedProducts.current = result.products; storedCategories.current = result.categories;
      savedContent.current = draftContent(result); storedContent.current = content(result);
      setCatalog((now) => keepTypedSince(result, sentFrom, now)); saves.draftSaved();
      if (refused) setValidationErrors({}); else setNotice(text(locale, "Catalog draft saved.", "تم حفظ مسودة الكتالوج."));
      return true;
    } catch (reason) { say(asError(reason).message); }
    finally { setSaving(false); }
    return false;
  }

  function changeList(of: string, products: CatalogProduct[], after?: () => Promise<void>) {
    setListed({ of, state: "saving" });
    void saveDraft({ ...catalog!, products }).then(async (saved) => {
      setListed({ of, state: saved ? "saved" : "failed" });
      if (saved) await after?.();
    });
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
      setNewProduct({ ...NO_NEW_PRODUCT, categoryId: newProduct.categoryId });
      setNotice(text(locale, "Product added to the catalog draft", "تمت إضافة المنتج إلى مسودة الكتالوج"));
      // Back to the list, where the new product can be seen.
      setQuery(""); setTab(categoryId ?? "all"); view.close();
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
  const ids = new Set(products.map((product) => product.id));
  function badIds() {
    return new Set([...badCards, ...Object.keys(boxes).filter((id) => priceBoxProblem(boxes[id], locale) || prepBoxProblem(boxes[id], locale))].filter((id) => ids.has(id)));
  }
  function unsavedMenu() {
    return catalog !== null && (badIds().size > 0 || content(catalog) !== storedContent.current);
  }
  const unsaved = () => catalog !== null && ([newProduct.code, newProduct.titleEn, newProduct.titleAr, newProduct.price].some((value) => value.trim())
    || categoryTyped.current || unsavedMenu() || offers.unsaved(catalog.products));

  function changeProduct(updated: CatalogProduct) {
    setCatalog((current) => {
      if (!current) return current;
      const next = { ...current, products: current.products.map((item) => item.id === updated.id ? updated : item) };
      setValidationErrors(validateCatalogDraft(next, locale, pageLanguage));
      return next;
    });
  }
  const edited = (id: string) => { saves.edited(id); saves.edited(LIST_SAVE); };
  const typeBoxes = (id: string, patch: Boxes) => setBoxes((now) => ({ ...now, [id]: { ...now[id], ...patch } }));

  const untitled = new Set(catalog ? Object.keys(validateCatalogDraft(catalog, locale, pageLanguage)).filter((key) => key.includes(":title.")).map((key) => key.split(":")[0]!) : []);
  const openProduct = products.find((product) => product.id === view.product) ?? null;
  const onList = !openProduct && !view.adding;
  const unit = currencyLabel(currency, locale);
  const listSave = saves.states[LIST_SAVE];
  const toSave = onList && (unsavedMenu() || listSave?.status === "saving");
  const offerWaiting = offers.offers && !unpublishedPage.current ? waitingOffers(offers.offers) : [];
  const menuWaiting = catalog !== null && catalog.revision !== publishedRevision;
  const waiting = [...changed, ...offerWaiting.flatMap((offer) => offer.draft.productIds.slice(0, 1).map((id) => text(locale, `${productName(id)} offer`, `عرض ${productName(id)}`)))];
  const sheetProduct = products.find((product) => product.id === offers.openId) ?? null;
  const Back = locale === "ar" ? ArrowRight : ArrowLeft;

  return <div data-testid="owner-main" data-page="owner-catalog">
    <LeaveGuard locale={locale} unsaved={unsaved} />
    {onList ? <ProductsHeader locale={locale} title={labels[locale].catalog} onAdd={catalog && !loading && !error ? () => { setAdded("idle"); setNewProduct((now) => ({ ...now, categoryId: tab === "all" ? now.categoryId : tab })); view.openAdd(); } : null} />
      : <Button type="button" variant="secondary" size="touch" className="mb-3" data-help="catalog.back" onClick={view.close}><Back aria-hidden="true" />{labels[locale].catalog}</Button>}
    {/* What a lesson is told by controls that are gone by the time the answer comes. */}
    <span hidden data-help-report={listed.of} data-help-state={listed.state} />
    <span hidden data-help-report="catalog.add-product.save" data-help-state={added} />
    <span hidden data-help-report="catalog.publish" data-help-state={publishState} />
    {onList && <span hidden data-help-report="catalog.product.save" data-help-state={listSave?.status ?? "idle"} />}
    <span hidden data-help-report="catalog.offer.save" data-help-state={offers.state} />
    {notice && <p ref={noticeRef} role="status" className="mb-3 text-sm">{notice}</p>}
    {loading ? <LoadingState label={locale === "ar" ? "جارٍ تحميل الكتالوج" : "Loading catalog"} /> : error || !catalog ? <ErrorState error={{ code: "catalog_load_failed", message: error?.message ?? "" }} onRetry={() => void load()} /> : <>
      {/* One column that may be narrower than its content, so the sideways category tabs scroll instead of widening the page. */}
      <div hidden={!onList} className="grid grid-cols-[minmax(0,1fr)] gap-4">
        <ProductList locale={locale} products={products} categories={catalog.categories} untitled={untitled} query={query} onQuery={setQuery} tab={tab} onTab={setTab}
          row={(product, first) => <ProductRow key={product.id} businessId={businessId} pageId={pageId} locale={locale} product={product} currency={unit} boxes={boxes[product.id]}
            offer={offers.offers ? offerCell(offers.offerOf(product.id), product.priceMinor, locale) : null} needsTitle={untitled.has(product.id)} quickAction={first}
            onBoxes={(patch) => { typeBoxes(product.id, patch); edited(product.id); }}
            onChange={(patch) => { edited(product.id); changeProduct({ ...product, ...patch }); }}
            onSoldOut={(until) => setCatalog((current) => current && { ...current, products: current.products.map((item) => item.id === product.id ? { ...item, soldOutUntilUtc: until } : item) })}
            onOpen={() => view.openProduct(product.id)} onOffer={() => offers.open(product.id)} />} />
        <CategoriesPanel businessId={businessId} pageId={pageId} categories={catalog.categories} products={products} locale={locale} saving={saving} onChange={(categories) => setCatalog((current) => current ? { ...current, categories } : current)} onSave={() => saveDraft(catalog)} onPending={(typed) => { categoryTyped.current = typed; }} />
        <SuggestedFields suggestions={suggestions} fields={definitions.customFields} locale={locale} saving={saving} onAdd={(suggestion) => void addSuggestedField(suggestion)} />
      </div>
      {products.map((product, index) => (product.id === openProduct?.id || badCards.includes(product.id)) && <div key={product.id} hidden={product.id !== openProduct?.id}>
        <ProductCard businessId={businessId} pageId={pageId} product={product} index={index} count={products.length} categories={catalog.categories} fields={definitions.customFields} optionGroups={definitions.optionGroups} locale={locale} errors={validationErrors} saving={saving}
          onChange={changeProduct} boxes={boxes[product.id] ?? {}} onBoxes={(patch) => typeBoxes(product.id, patch)}
          save={saves.states[product.id]} onEdit={() => edited(product.id)}
          unseenByGuests={unpublishedPage.current || unseen.current.has(product.id)}
          offerNote={offers.offerOf(product.id) && isOwnOffer(offers.offerOf(product.id)!) ? text(locale, "Its offer ends too.", "وعرضه هينتهي كمان.") : undefined}
          onBadNumber={(id, bad) => { if (bad) badNumbers.current.add(id); else badNumbers.current.delete(id); setBadCards((now) => bad === now.includes(id) ? now : bad ? [...now, id] : now.filter((entry) => entry !== id)); }}
          onSave={() => void saves.run(product.id, (refused) => saveDraft(catalog, refused))}
          onDuplicate={() => { const copy = duplicateProduct(product, new Set(catalog.products.map((item) => item.productCode))); changeList("catalog.product.duplicate", [...catalog.products.slice(0, index + 1), copy, ...catalog.products.slice(index + 1)]); }}
          onDelete={() => changeList("catalog.product.delete.confirm", catalog.products.filter((item) => item.id !== product.id), async () => {
            view.close();
            await offers.endFor(product.id).catch((reason) => setNotice(text(locale, `Deleted, but its offer is still there: ${asError(reason).message}`, `اتمسح، بس العرض لسه موجود: ${asError(reason).message}`)));
          })}
          onMove={(offset) => changeList("catalog.product.actions", reorder(catalog.products, index, offset))} />
      </div>)}
      {view.adding && <AddProductForm locale={locale} value={newProduct} categories={catalog.categories} saving={saving} state={added} onChange={setNewProduct} onSubmit={(event) => void createProduct(event)} />}
      <PublishBar locale={locale} statusShown={publishing || publishOutcome !== null}
        status={<CatalogPublishStatus businessId={businessId} pageId={pageId} locale={locale} publishing={publishing} outcome={publishOutcome} newerChanges={publishOutcome !== null && "sent" in publishOutcome && draftContent(catalog) !== publishOutcome.sent} />}
        save={toSave ? { state: listSave, disabled: saving || badIds().size > 0, problem: badIds().size ? text(locale, "Fix the number marked in red first.", "صلّح الرقم المعلّم بالأحمر الأول.") : "", onSave: () => void saves.run(LIST_SAVE, (refused) => saveDraft(catalog, refused)) } : null}
        publish={!unsavedMenu() && (menuWaiting || offerWaiting.length || publishing) ? { state: publishState, busy: publishing, disabled: saving || publishing, waiting: waitingLine(waiting, locale), onPublish: () => void publish() } : null} />
      {sheetProduct && <OfferSheet businessId={businessId} pageId={pageId} locale={locale} currency={unit} product={sheetProduct} productName={productName}
        offer={offers.offerOf(sheetProduct.id)} choice={offers.choiceOf(sheetProduct)} onChoice={(choice) => offers.type(sheetProduct.id, choice)}
        busy={offers.busy} error={offers.error} onClose={offers.close}
        onSave={() => { setPublishOutcome(null); setPublication({ state: "idle", of: null }); void offers.save(sheetProduct); }} />}
    </>}
  </div>;
}

/** What a save changed, by name, for the line that says what waits to be published. */
function changedNames(before: CatalogDraft, after: CatalogDraft, locale: Locale): string[] {
  const one = (product: CatalogProduct) => content({ categories: [], products: [product] });
  const stored = new Map(before.products.map((product) => [product.id, product]));
  const names = after.products.filter((product) => { const old = stored.get(product.id); return !old || one(old) !== one(product); }).map((product) => nameOf(product, locale));
  const kept = new Set(after.products.map((product) => product.id));
  for (const [id, product] of stored) if (!kept.has(id)) names.push(text(locale, `${nameOf(product, locale)} (deleted)`, `${nameOf(product, locale)} (محذوف)`));
  if (content({ categories: before.categories, products: [] }) !== content({ categories: after.categories, products: [] })) names.push(text(locale, "categories", "الفئات"));
  return names;
}

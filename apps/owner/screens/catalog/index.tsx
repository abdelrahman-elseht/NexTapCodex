// Owns catalog loading, revision-fenced writes, what waits to be saved or published, and the composition of the list, a
// product's page, and the windows for a new product, a category, a product's choices and its offer.
import { Suspense, useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Plus } from "lucide-react";
import { ErrorState, LoadingState } from "@/apps/shared/data-state";
import { Button } from "@/apps/shared/components/ui/button";
import { ownerBusinessRequest, ownerGet, ownerPost, ownerPut } from "../../api";
import { asError, labels, TourButton } from "../../ui";
import { FeatureGate, lockedTier, usePlanFeatures } from "../../plan-features";
import { ownerErrorText } from "../../error-text";
import { CATALOG_PRODUCT_LIMIT } from "@/workers/phase1-foundation/src/domain/catalog-limits";
import { PhotoRoom } from "../live-editor/editors/photo-picker";
import { menuPhotos, offerPhotos, photoOverLimit, sectionPhotos } from "./photo-room";
import type { ContextProps } from "../../types";
import { CategorySheet } from "./category-sheet";
import { addSuggestedFieldRequest, duplicateProduct, notOnGuestMenu, parseCatalogPriceMinor, saveCatalogDraftRequest, pageLanguageOfDraft, tidy, toCatalogPayload, validateCatalogDraft, validateOwnerCatalog, type CatalogCategory, type CatalogDraft, type CatalogProduct, type CustomField, type Locale, type OptionGroup } from "./catalog-model";
import { ProductPage } from "./product-page";
import { ChangedElsewhere, content, keepPhotoTypes, keepTypedSince, sendDraft, useProductSaves } from "./save-changes";
import { changedElsewhereText, changedProducts, mergeDraft } from "./merge-draft";
import { LeaveGuard } from "../../leave-guard";
import { SuggestedFields, type FieldSuggestion } from "./suggested-fields";
import { createSingleRun } from "../../publish-feedback";
import { catalogPublishOutcome, CatalogPublishStatus, type CatalogPublishAnswer, type CatalogPublishOutcome } from "./publish-status";
import { arCount, enCount } from "@/apps/shared/plural";
import { currencyLabel, pageCurrency } from "../live-editor/editors/currency";
import { AddProductWindow, newProductTyped, NO_NEW_PRODUCT } from "./add-product";
import { priceBoxProblem, prepBoxProblem, type Boxes } from "./boxes";
import { OfferSheet } from "./offer-sheet";
import { isOwnOffer, offerCell, offerPrice, waitingOffers } from "./offer-view";
import { OptionFlow } from "./option-flow";
import { addButton } from "./sheet-parts";
import { headingOf, ProductList, ProductsHeader } from "./product-list";
import { AlsoRow, nameOf, ProductRow } from "./product-row";
import { AddFromMenu } from "./add-from-menu";
import { useFromMenu } from "./use-from-menu";
import { PublishBar, waitingLine } from "./publish-bar";
import { SoldOutToday } from "./sold-out-today";
import { UNDO_MS, useHeldDelete, type HeldDelete } from "./use-held-delete";
import { useOffers } from "./use-offers";
import { useView } from "./use-view";
import { MenuTimesPage, ServedSheet } from "./menu-times/lazy";
import { mayMake, NewButtons } from "./menu-times/new-buttons";
import { menuDate, sameTimes, setItemTimes, withTime } from "./menu-times/model";
import { followedWords, servedCell } from "./served-view";
import { MenuTimesLine } from "./menu-times-line";
import { useMenuTimesSave } from "./use-menu-times-save";
import type { HoursContent } from "./menu-times/day";
import type { Typed } from "./menu-times/time-sheet";

type CatalogResponse = CatalogDraft & { revision: number; publishedRevision?: number };
type Definitions = { customFields: CustomField[]; optionGroups: OptionGroup[] };
/** "published" only once the Worker confirms the guest page shows the new menu; "sent" while the guest copies still wait;
 *  "offline" when the page itself was never published, so guests see nothing yet. */
type PublishState = "idle" | "publishing" | "published" | "sent" | "offline" | "failed";
type PageDraft = { publishedRevision?: number | null; timezone?: string };
/** The bottom button's own save state, beside each product's (save-changes.tsx). */
const LIST_SAVE = "list";
/** What the lessons read from the Publish button for each way a publish ends (publish-status.tsx). */
const publishStates = { live: "published", delayed: "sent", not_published: "offline", failed: "failed", unconfirmed: "failed" } as const;
/** A delete that could not be sent after the screen was left, said when it is opened again. */
const notDeleted = new Map<string, { en: string; ar: string }>();
const emptyDefinitions: Definitions = { customFields: [], optionGroups: [] };
const text = (locale: Locale, en: string, ar: string) => locale === "en" ? en : ar;
/** What two lists of times would store, told apart. */
const timesText = (times: CatalogDraft["menuTimes"]) => JSON.stringify(tidy(times ?? []));

/** The menu comes with tier 2; on tier 1 the screen says so instead of loading what the Worker refuses. */
/** `mayPublish`: false for a helper without publish access, who is told who publishes instead of being given a button. */
export default function Catalog(props: ContextProps & { mayPublish?: boolean }) {
  // One editor per page: switching page leaves it, which sends a delete still held for Undo.
  return <FeatureGate businessId={props.businessId} feature="catalog" locale={props.locale} page="owner-catalog" title={labels[props.locale].catalog}>
    <CatalogEditor key={`${props.businessId}/${props.pageId}`} {...props} /></FeatureGate>;
}

function CatalogEditor({ businessId, pageId, locale, mayPublish = true }: ContextProps & { mayPublish?: boolean }) {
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
  // The open windows: a product's choices, and a category (null id: a new one).
  const [flow, setFlow] = useState<{ productId: string; groupId?: string } | null>(null);
  const [categoryOpen, setCategoryOpen] = useState<{ id: string | null } | null>(null);
  const [addMessage, setAddMessage] = useState<{ text: string; problem: boolean; box?: "name" | "category" }>({ text: "", problem: false });
  // For the lessons: what the last "Save category" did.
  const [categorySaved, setCategorySaved] = useState<"idle" | "saving" | "saved" | "failed">("idle");
  // What was saved on this screen since the last publish, by name; after a reload only the server's numbers are known.
  const [changed, setChanged] = useState<string[]>([]);
  const [publishedRevision, setPublishedRevision] = useState<number | undefined>(undefined);
  const view = useView();
  const [error, setError] = useState<Error | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  // For the lessons: what "Add and close" did, and what the last Duplicate, Delete or Up/Down did (they save at once, and
  // their button can be gone by then).
  const [added, setAdded] = useState("idle");
  const [listed, setListed] = useState({ of: "catalog.product.duplicate", state: "idle" });
  const [notice, setNotice] = useState("");
  // What a deleted category did with its items, said above the bottom button: there is no way back to offer.
  const [categoryGone, setCategoryGone] = useState<Record<Locale, string> | null>(null);
  useEffect(() => {
    if (!categoryGone) return;
    const timer = setTimeout(() => setCategoryGone(null), UNDO_MS);
    return () => clearTimeout(timer);
  }, [categoryGone]);
  // The plan's photo limit (already read for the screen's lock) and the page's counted photos outside the menu.
  const plan = usePlanFeatures(businessId);
  const [pagePhotos, setPagePhotos] = useState<string[]>([]);
  const [publishing, setPublishing] = useState(false);
  const [publishOutcome, setPublishOutcome] = useState<CatalogPublishOutcome | null>(null);
  const [publishOnce] = useState(createSingleRun);
  // What the server holds, and a window with something typed: leaving asks while the screen holds more than that.
  const storedContent = useRef("");
  const storedCategories = useRef<CatalogDraft["categories"]>([]);
  const storedTimes = useRef<CatalogDraft["menuTimes"]>(undefined);
  const storedRevision = useRef(0);
  // The screen as last drawn, for what answers after a request.
  const drawn = useRef<CatalogResponse | null>(null);
  drawn.current = catalog;
  const windowTyped = useRef(false);
  // Products with a number box that holds something else (product-page.tsx).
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
  const hold = useHeldDelete(sendDelete);
  // A delete answers "saved" at once, so the last one's answer is cleared when a product is opened: the next is new.
  useEffect(() => { if (view.product) setListed((now) => now.of === "catalog.product.delete.confirm" ? { ...now, state: "idle" } : now); }, [view.product]);

  const productName = (id: string) => { const found = catalog?.products.find((product) => product.id === id); return found ? nameOf(found, locale) : id; };
  // The café's own clock, as the page draft names it: offer times are typed and shown on it (the offer card does the same).
  const [timeZone, setTimeZone] = useState("Africa/Cairo");
  // The opening hours, for the Menu times page's bar and warnings; and what its time window holds when Back closes it.
  const [hours, setHours] = useState<HoursContent>({});
  const typedTime = useRef<Typed | null>(null);
  const offers = useOffers({ businessId, pageId, locale, timeZone, productName, saveMenu: async () => {
    // A delete still held goes with an offer's save, alone when nothing else waits.
    if (!catalog || !unsavedMenu()) { await hold.flush(); return null; }
    if (badIds().size) return text(locale, "Fix the number marked in red first.", "صحّح الرقم المحدد بالأحمر أولًا.");
    let reason = "";
    return await saveDraft(catalog, (words) => { reason = words; }) ? null : reason;
  } });

  async function load() {
    setLoading(true); setError(null); setPublishOutcome(null); saves.reset(); unanswered.current.clear(); badNumbers.current.clear(); windowTyped.current = false;
    setNewProduct(NO_NEW_PRODUCT); setBoxes({}); setBadCards([]); setChanged([]); setFlow(null); setCategoryOpen(null); typedTime.current = null; times.forget();
    try {
      // Asked together, so they leave as one request (api-batch.ts); the offers are not needed for the menu to work.
      const [value, defs, page, presetList] = await Promise.all([
        ownerGet<CatalogResponse>(businessId, pageId, "/catalog"),
        ownerGet<Definitions>(businessId, pageId, "/catalog/definitions"),
        ownerGet<PageDraft & { businessTypePresetId?: string; sections?: Array<{ kind?: string; content?: { language?: unknown; currency?: unknown } }> }>(businessId, pageId, "/draft"),
        ownerBusinessRequest<{ presets: Array<{ id: string; fieldSuggestions: FieldSuggestion[] }> }>(businessId, "/business-type-presets"),
        offers.read(),
      ]);
      storedContent.current = content(value);
      setCatalog(value); setDefinitions(defs); setPageLanguage(pageLanguageOfDraft(page)); setTimeZone(page.timezone || "Africa/Cairo"); setPublishedRevision(value.publishedRevision);
      setPagePhotos(sectionPhotos(page.sections ?? []));
      setHours((page.sections?.find((section) => section.kind === "profile-view")?.content ?? {}) as HoursContent);
      setCurrency(pageCurrency(page.sections?.find((section) => section.kind === "profile-view")?.content as { currency?: unknown } | undefined));
      unpublishedPage.current = page.publishedRevision === null;
      storedProducts.current = value.products; storedCategories.current = value.categories; storedTimes.current = value.menuTimes; storedRevision.current = value.revision;
      const left = notDeleted.get(`${businessId}/${pageId}`);
      if (left) { notDeleted.delete(`${businessId}/${pageId}`); setNotice(left[locale]); }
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
      // A delete still held goes first, so it is in what is published; one that cannot be sent says so and nothing is.
      if ((hold.held || hold.sending()) && !await hold.flush()) return;
      setPublishing(true); setNotice(""); setPublishOutcome(null); setPublication({ state: "publishing", of: drawn.current });
      const revision = storedRevision.current;
      const outcome = await catalogPublishOutcome(() => ownerPost<CatalogPublishAnswer>(businessId, pageId, "/catalog/publish", { expectedRevision: revision }), storedContent.current);
      if (outcome.kind !== "failed") {
        // With no answer the menu may be live, so only a product no publish would show still counts as unseen.
        const missing = notOnGuestMenu(storedProducts.current);
        if (outcome.kind !== "unconfirmed") unpublishedPage.current = outcome.kind === "not_published";
        unseen.current = new Set(outcome.kind === "unconfirmed" ? missing.filter((id) => unseen.current.has(id)) : missing);
        if (!unpublishedPage.current) saves.draftPublished();
        if (outcome.kind !== "unconfirmed") { setPublishedRevision(revision); setChanged([]); await offers.read(); }
      }
      // Said as it is: a menu with nothing on it (all deleted, hidden or in no category) is not "your customers see it".
      const empty = notOnGuestMenu(storedProducts.current).length === storedProducts.current.length;
      setPublishOutcome(empty && (outcome.kind === "live" || outcome.kind === "delayed") ? { ...outcome, empty } : outcome); setPublishing(false); setPublication({ state: publishStates[outcome.kind], of: drawn.current });
    });
  }

  /** `refused`: a product's own Save button, which says the outcome itself, so the page's notice stays empty.
   *  `sentFrom`: the draft on screen that `typed` was built from. */
  async function saveDraft(typed: CatalogResponse, refused?: (reason: string) => void, sentFrom: CatalogResponse = catalog!): Promise<boolean> {
    const say = refused ?? setNotice;
    // A delete still held goes with this save, and Undo ends. Should the save not happen, the delete is sent by itself.
    const carried = hold.take();
    const alone = () => { if (carried) void hold.deliver(carried); };
    if (hold.sending()) await hold.sending();
    const next = hold.gone.size ? { ...typed, products: typed.products.filter((product) => !hold.gone.has(product.id)) } : typed;
    const issues = validateCatalogDraft(next, locale, pageLanguage);
    // Its box already says why; the draft still holds the number from before, which must not be saved for it.
    for (const product of next.products) if (badNumbers.current.has(product.id)) issues[`${product.id}:numbers`] = "number";
    setValidationErrors(issues);
    // Said where the owner looks: the marked fields can sit in a closed product far from the button pressed (browser test 2026-12-21, Save categories on an Arabic page).
    const blocked = new Set(Object.keys(issues).map((key) => key.split(":")[0])).size;
    if (blocked) {
      say(text(locale, blocked === 1 ? "Nothing was saved: 1 product needs a fix first. Press its name." : `Nothing was saved: ${blocked} products need a fix first. Press each name.`, blocked === 1 ? "لم يُحفظ شيء: يوجد منتج واحد يحتاج إلى تعديل أولًا. اضغط على اسمه." : `لم يُحفظ شيء: يجب تعديل ${arCount(blocked, ["منتج واحد", "منتجين", "منتجات", "منتجًا"])} أولًا. اضغط على كل اسم.`));
      if (refused) setNotice(""); else setBlockedSave((count) => count + 1);
      alone();
      return false;
    }
    // Checked as it will be sent: a blank second-language line is left out, not refused.
    const invalidCustomField = validateOwnerCatalog(toCatalogPayload(next), definitions, locale, pageLanguage);
    if (invalidCustomField) { if (refused) setNotice(""); say(invalidCustomField); alone(); return false; }
    setSaving(true); setNotice(""); setPublishOutcome(null);
    // Sent only when changed, so a save of anything else is not judged on the times.
    const newTimes = timesText(next.menuTimes) === timesText(storedTimes.current) ? undefined : next.menuTimes ?? [];
    try {
      const result = await sendDraft<CatalogResponse>({
        draft: next, revision: storedRevision.current, unanswered: unanswered.current,
        put: (revision) => saveCatalogDraftRequest<CatalogResponse>((path, body) => ownerPut(businessId, pageId, path, body), revision, next, newTimes),
        read: () => ownerGet<CatalogResponse>(businessId, pageId, "/catalog"),
      });
      // A product this save adds is on no published menu yet.
      for (const product of result.products) if (!sentFrom.products.some((before) => before.id === product.id)) unseen.current.add(product.id);
      nowStored(result);
      setCatalog((now) => keepTypedSince(keepPhotoTypes(result, next, now ?? sentFrom), sentFrom, now)); saves.draftSaved();
      if (refused) setValidationErrors({}); else setNotice(text(locale, "Catalog draft saved.", "تم حفظ مسودة الكتالوج."));
      if (carried) await endOfferOf(carried.id);
      return true;
    } catch (reason) {
      if (reason instanceof ChangedElsewhere) say(loadChanges(sentFrom, reason.stored as CatalogResponse));
      else say(asError(reason).message);
      alone();
    }
    finally { setSaving(false); }
    return false;
  }

  /** Keeps what the server now holds, and names what that save changed. */
  function nowStored(result: CatalogResponse) {
    const before = { categories: storedCategories.current, products: storedProducts.current, menuTimes: storedTimes.current };
    setChanged((names) => [...new Set([...names, ...changedNames(before, result, locale)])]);
    storedProducts.current = result.products; storedCategories.current = result.categories; storedTimes.current = result.menuTimes; storedRevision.current = result.revision;
    storedContent.current = content(result);
  }

  /** A deleted product's own offer ends with it; the delete stands even when that fails. */
  async function endOfferOf(id: string) {
    await offers.endFor(id).catch((reason) => setNotice(text(locale, `Deleted, but its offer is still there: ${asError(reason).message}`, `تم الحذف، لكن العرض لا يزال موجودًا: ${asError(reason).message}`)));
  }

  /** The held delete's own save: the stored menu without that product, so it saves nothing else typed on the screen. */
  async function sendDelete({ id, name }: HeldDelete): Promise<boolean> {
    const stored = { categories: storedCategories.current, menuTimes: storedTimes.current, products: storedProducts.current.filter((product) => product.id !== id) };
    setSaving(true); setPublishOutcome(null);
    try {
      const result = await sendDraft<CatalogResponse>({
        draft: stored, revision: storedRevision.current, unanswered: unanswered.current,
        put: (revision) => saveCatalogDraftRequest<CatalogResponse>((path, body) => ownerPut(businessId, pageId, path, body), revision, stored),
        read: () => ownerGet<CatalogResponse>(businessId, pageId, "/catalog"),
      });
      nowStored(result);
      setCatalog((now) => now && { ...now, revision: result.revision, ...(result.publishedRevision === undefined ? {} : { publishedRevision: result.publishedRevision }), products: now.products.filter((product) => product.id !== id) });
      saves.draftSaved();
    } catch (reason) {
      hold.gone.delete(id);
      const elsewhere = reason instanceof ChangedElsewhere;
      if (elsewhere) loadChanges(drawn.current!, reason.stored as CatalogResponse);
      const why = elsewhere ? null : asError(reason).message;
      const words = { en: `${name} was not deleted. ${why ?? "Your products were changed somewhere else. Delete it again."}`,
        ar: `لم يُحذف «${name}». ${why ?? "تغيّرت المنتجات من مكان آخر. احذفه مرة أخرى."}` };
      if (hold.left.current) notDeleted.set(`${businessId}/${pageId}`, words); else setNotice(words[locale]);
      return false;
    }
    finally { setSaving(false); }
    await endOfferOf(id);
    return true;
  }

  /** Someone else saved first: their draft is loaded with what was typed here kept on top, so the next press saves both. */
  function loadChanges(sentFrom: CatalogResponse, stored: CatalogResponse): string {
    const base = { categories: storedCategories.current, menuTimes: storedTimes.current, products: storedProducts.current };
    const { both, gone } = mergeDraft(base, sentFrom, stored);
    storedProducts.current = stored.products; storedCategories.current = stored.categories; storedTimes.current = stored.menuTimes; storedRevision.current = stored.revision;
    storedContent.current = content(stored);
    setCatalog((now) => mergeDraft(base, now ?? sentFrom, stored).draft);
    times.noUndo();
    setValidationErrors({});
    return changedElsewhereText(locale, both.map((product) => nameOf(product, locale)), gone.map((product) => nameOf(product, locale)));
  }

  function changeList(of: string, products: CatalogProduct[]) {
    setListed({ of, state: "saving" });
    void saveDraft({ ...catalog!, products }).then((saved) => setListed({ of, state: saved ? "saved" : "failed" }));
  }

  /** Delete: the product leaves the screen now and is sent after the 10 seconds of Undo (use-held-delete.ts). */
  function remove(product: CatalogProduct) {
    view.close();
    fromMenu.forget(); setNotice(""); setCategoryGone(null); setPublishOutcome(null);
    setListed({ of: "catalog.product.delete.confirm", state: "saved" });
    hold.hold({ id: product.id, name: nameOf(product, locale) });
  }

  /** "Add and next" keeps the window open for another; "Add and close" returns to the list. */
  async function addProduct(close: boolean) {
    if (!catalog) return;
    const named = (value: { en: string; ar: string }) => Boolean(pageLanguage ? value[pageLanguage] : value.en || value.ar);
    const fail = (words: string, box?: "name" | "category") => { setAddMessage({ text: words, problem: true, ...(box ? { box } : {}) }); setAdded("failed"); };
    const language = pageLanguage === "ar" ? text(locale, "in Arabic", "بالعربية") : pageLanguage === "en" ? text(locale, "in English", "بالإنجليزية") : "";
    if (full) return fail(full);
    const title = { en: newProduct.titleEn.trim(), ar: newProduct.titleAr.trim() };
    const priceMinor = parseCatalogPriceMinor(newProduct.price);
    if (!named(title)) return fail(text(locale, `Type the name ${language} first.`, `اكتب الاسم ${language} أولًا.`), "name");
    if (priceMinor === undefined) return fail(text(locale, "Price must be at least 0, with up to two decimal places.", "يجب ألا يقل السعر عن 0 وألا يتجاوز منزلتين عشريتين."));
    // Customers only see products inside a category: the typed new one, else the chosen one, else the first.
    let categories = catalog.categories;
    let categoryId = categories.find((category) => category.id === newProduct.categoryId)?.id ?? categories[0]?.id;
    if (newProduct.newCategory) {
      const name = { en: newProduct.newCategory.en.trim(), ar: newProduct.newCategory.ar.trim() };
      if (!named(name)) return fail(text(locale, `Name the new category ${language}.`, `اكتب اسم الفئة الجديدة ${language}.`), "category");
      const category: CatalogCategory = { id: crypto.randomUUID(), title: name };
      categories = [...categories, category]; categoryId = category.id;
    }
    // The code is filled in for the owner; they can change it on the product's page.
    const id = crypto.randomUUID();
    const product: CatalogProduct = { id, productCode: `P-${id.slice(0, 8).toUpperCase()}`, title, options: newProduct.options, priceMinor, visible: true, priceVisible: priceMinor !== null,
      categoryIds: categoryId ? [categoryId] : [], customFields: {}, ...(newProduct.imageAssetId ? { imageAssetId: newProduct.imageAssetId, imageContentType: newProduct.imageContentType ?? null } : {}) };
    setAdded("saving"); setAddMessage({ text: "", problem: false });
    let why = "";
    const saved = await saveDraft({ ...catalog, categories, products: [...catalog.products, product] }, (words) => { why = words; });
    setAdded(saved ? "saved" : "failed");
    if (!saved) return setAddMessage({ text: why, problem: true });
    setNewProduct({ ...NO_NEW_PRODUCT, categoryId: categoryId ?? "" });
    const added = nameOf(product, locale);
    if (close) {
      setNotice(mayPublish ? text(locale, `Added ${added}. Only you see it until you publish.`, `تمت إضافة ${added}. لا يراه غيرك حتى تنشر.`)
        : text(locale, `Added ${added}. Someone who can publish has to publish it.`, `تمت إضافة ${added}. يلزم أن ينشره من له صلاحية النشر.`));
      // Back to the list, where the new product can be seen.
      setQuery(""); setTab("all"); view.close();
    } else setAddMessage({ text: text(locale, `Added ${added}. Type the next one.`, `تمت إضافة ${added}. اكتب التالي.`), problem: false });
  }

  async function saveCategories(categories: CatalogCategory[], products: CatalogProduct[], done: Record<Locale, string> | null = null): Promise<string | null> {
    let why = "";
    setCategorySaved("saving"); setCategoryGone(null); fromMenu.forget();
    const saved = await saveDraft({ ...catalog!, categories, products }, (words) => { why = words; });
    setCategorySaved(saved ? "saved" : "failed");
    if (saved) setCategoryGone(done);
    return saved ? null : why || text(locale, "Not saved. Try again.", "لم يُحفظ. حاول مرة أخرى.");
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

  const products = (catalog?.products ?? []).filter((product) => !hold.gone.has(product.id));
  const ids = new Set(products.map((product) => product.id));
  // Said before the save: the menu already holds all the items its plan (or any plan) allows.
  const itemLimit = plan?.itemLimit ?? CATALOG_PRODUCT_LIMIT;
  const full = products.length < itemLimit ? null : ownerErrorText(itemLimit < CATALOG_PRODUCT_LIMIT ? "plan_item_limit" : "catalog_product_limit", "", locale);
  function badIds() {
    return new Set([...badCards, ...Object.keys(boxes).filter((id) => priceBoxProblem(boxes[id], locale) || prepBoxProblem(boxes[id], locale))].filter((id) => ids.has(id)));
  }
  function unsavedMenu() {
    if (catalog === null) return false;
    if (badIds().size > 0) return true;
    if (!hold.gone.size) return content(catalog) !== storedContent.current;
    // A deleted product is not "typed and not saved", whatever was typed on it.
    const kept = (list: CatalogProduct[]) => list.filter((product) => !hold.gone.has(product.id));
    return content({ ...catalog, products: kept(catalog.products) }) !== content({ categories: storedCategories.current, menuTimes: storedTimes.current, products: kept(storedProducts.current) });
  }
  const unsaved = () => catalog !== null && (newProductTyped(newProduct) || typedTime.current !== null || windowTyped.current || unsavedMenu() || offers.unsaved(products));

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
  // The new-product window opens over the list, so the list stays where it was.
  const onTimes = !openProduct && view.times;
  const onList = !openProduct && !onTimes;
  const unit = currencyLabel(currency, locale);
  // The bottom button saves the whole draft either way; a product's page keeps its own saved or failed state.
  const saveKey = openProduct?.id ?? LIST_SAVE;
  const barSave = saves.states[saveKey];
  const toSave = unsavedMenu() || barSave?.status === "saving" || barSave?.status === "failed";
  // The one Save sends every product, so a product's page names the others it would save too.
  const alsoSaved = openProduct && toSave ? changedProducts(storedProducts.current, products).filter((product) => product.id !== openProduct.id) : [];
  const openTitleMissing = openProduct !== null && untitled.has(openProduct.id);
  // Up and Down move a product among the ones listed under the same heading.
  const mates = openProduct && catalog ? products.filter((product) => headingOf(product, catalog.categories) === headingOf(openProduct, catalog.categories)) : [];
  function move(offset: -1 | 1) {
    const at = mates.findIndex((product) => product.id === openProduct!.id), other = mates[at + offset];
    if (!other) return;
    changeList("catalog.product.place.moves", products.map((product) => product.id === openProduct!.id ? other : product.id === other.id ? openProduct! : product));
  }
  const times = useMenuTimesSave<CatalogResponse>({ drawn, locale, show: setCatalog,
    run: (save) => void saves.run(LIST_SAVE, save), save: (draft, refused) => saveDraft(draft, refused, draft),
    busy: () => saving || saves.busy(LIST_SAVE), phase: `${saving} ${saves.states[LIST_SAVE]?.status}` });
  // One Undo at a time, for the newest thing done.
  const fromMenu = useFromMenu({ products, save: (next, refused) => { times.noUndo(); return saveDraft({ ...catalog!, products: next }, refused); },
    said: (ids, categoryId) => addedWords(ids.length, catalog!.categories.find((category) => category.id === categoryId)!), locale });
  function add(categoryId: string | null) {
    setAdded("idle"); setAddMessage({ text: full ?? "", problem: Boolean(full) });
    setNewProduct((now) => ({ ...now, categoryId: categoryId ?? now.categoryId, ...(categoryId ? { newCategory: null } : {}) }));
    view.openAdd();
  }
  /** A change of menu times: shown at once, saved, then Undo. */
  function applyTimes(change: (draft: CatalogResponse) => CatalogResponse, said: Record<Locale, string>) {
    fromMenu.forget(); setCategoryGone(null);
    times.apply(change, said);
  }
  const servedProduct = products.find((product) => product.id === view.served) ?? null;
  const servedLock = lockedTier(plan, "menuTimes");
  const menuDay = menuDate(catalog?.menuTimes ?? [], timeZone);
  function saveServed(product: CatalogProduct, chosen: string[] | null) {
    view.close();
    if (sameTimes(chosen, product.times)) return;
    const said = (language: Locale) => `${nameOf(product, language)}: ${chosen === null ? text(language, "same as its sections", "مثل أقسامه") : followedWords(chosen, catalog!.menuTimes ?? [], language, menuDay)}`;
    applyTimes((current) => setItemTimes(current, product.id, chosen), { en: said("en"), ar: said("ar") });
  }
  const offerWaiting = offers.offers && !unpublishedPage.current ? waitingOffers(offers.offers) : [];
  const menuWaiting = catalog !== null && catalog.revision !== publishedRevision;
  const waiting = [...changed, ...offerWaiting.flatMap((offer) => offer.draft.productIds.slice(0, 1).map((id) => text(locale, `${productName(id)} offer`, `عرض ${productName(id)}`)))];
  const sheetProduct = products.find((product) => product.id === offers.openId) ?? null;
  const Back = locale === "ar" ? ArrowRight : ArrowLeft;
  const photoRoom = plan?.imageLimit ? { limit: plan.imageLimit, over: (current: string | null, next: string | null) => {
    const elsewhere = [...pagePhotos, ...(offers.offers ?? []).flatMap((offer) => offerPhotos(offer.draft))];
    // An open category's window holds its own photo, not the list's.
    const categories = (catalog?.categories ?? []).map((category) => category.id === categoryOpen?.id ? { ...category, imageAssetId: null } : category);
    return photoOverLimit({ limit: plan.imageLimit!, shown: [...menuPhotos(categories, products), ...elsewhere],
      stored: [...menuPhotos(storedCategories.current, storedProducts.current), ...elsewhere] }, current, next);
  } } : null;

  return <PhotoRoom.Provider value={photoRoom}><div data-testid="owner-main" data-page="owner-catalog">
    <LeaveGuard locale={locale} unsaved={unsaved} />
    {onList ? <ProductsHeader locale={locale} title={labels[locale].catalog} onAdd={catalog && !loading && !error ? () => add(tab === "all" ? null : tab) : null} />
      : <div className="mb-2 flex items-center justify-between gap-2">
        <Button type="button" variant="ghost" size="touch" className="-ms-3 font-semibold" data-help="catalog.back" onClick={view.close}><Back aria-hidden="true" />{labels[locale].catalog}</Button>
        {openProduct ? <TourButton sub="catalog-product" /> : plan !== undefined && servedLock === null && <TourButton sub="catalog-menu-times" />}
      </div>}
    {/* What a lesson is told by controls that are gone by the time the answer comes. */}
    <span hidden data-help-report={listed.of} data-help-state={listed.state} />
    {listed.of === "catalog.product.delete.confirm" && listed.state === "undone" && <span className="sr-only m-0" data-help="catalog.product.delete.undone" />}
    <span hidden data-help-report="catalog.add-product.save" data-help-state={added} />
    <span hidden data-help-report="catalog.categories.save" data-help-state={categorySaved} />
    <span hidden data-help-report="catalog.category.delete.yes" data-help-state={categorySaved} />
    <span hidden data-help-report="catalog.publish" data-help-state={publishState} />
    <span hidden data-help-report="catalog.product.save" data-help-state={barSave?.status ?? "idle"} />
    <span hidden data-help-report="catalog.offer.save" data-help-state={offers.state} />
    {notice && <p ref={noticeRef} role="status" className="mb-3 text-sm">{notice}</p>}
    {loading ? <LoadingState label={locale === "ar" ? "جارٍ تحميل الكتالوج" : "Loading catalog"} /> : error || !catalog ? <ErrorState error={{ code: "catalog_load_failed", message: error?.message ?? "" }} onRetry={() => void load()} /> : <>
      {/* One column that may be narrower than its content, so the sideways category tabs scroll instead of widening the page. */}
      <div hidden={!onList} className="grid grid-cols-[minmax(0,1fr)] gap-4">
        <ProductList above={<><SoldOutToday businessId={businessId} pageId={pageId} locale={locale} products={products} onDone={setNotice}
            onSelling={(sold) => setCatalog((current) => current && { ...current, products: current.products.map((item) => sold.includes(item.id) ? { ...item, soldOutUntilUtc: null } : item) })} />
            <MenuTimesLine locale={locale} plan={plan} times={catalog.menuTimes} date={menuDay} onOpen={view.openTimes} /></>}
          locale={locale} products={products} categories={catalog.categories} untitled={untitled} query={query} onQuery={setQuery} tab={tab} onTab={setTab}
          onAddHere={add} onFromMenu={fromMenu.open} onEditCategory={(id) => setCategoryOpen({ id })} onNewCategory={() => setCategoryOpen({ id: null })}
          row={(product, first, putIn, alsoIn) => alsoIn ? <AlsoRow key={product.id} businessId={businessId} pageId={pageId} locale={locale} product={product} alsoIn={alsoIn} onOpen={() => view.openProduct(product.id)} />
            : <ProductRow key={product.id} putIn={putIn} businessId={businessId} pageId={pageId} locale={locale} product={product} currency={unit} boxes={boxes[product.id]}
            offer={offers.offers ? offerCell(offers.offerOf(product.id), product.priceMinor, locale, timeZone) : null} needsTitle={untitled.has(product.id)} quickAction={first}
            served={{ ...servedCell(product, catalog.categories, servedLock === null ? catalog.menuTimes ?? [] : [], locale, menuDay), ...(plan === undefined ? { disabled: true } : servedLock === null ? {} : { locked: servedLock }) }}
            onServed={() => view.openServed(product.id)}
            onBoxes={(patch) => { typeBoxes(product.id, patch); edited(product.id); }}
            onChange={(patch) => { edited(product.id); changeProduct({ ...product, ...patch }); }}
            onSoldOut={(until) => setCatalog((current) => current && { ...current, products: current.products.map((item) => item.id === product.id ? { ...item, soldOutUntilUtc: until } : item) })}
            onOpen={() => view.openProduct(product.id)} onOffer={() => offers.open(product.id)} />} />
        <SuggestedFields suggestions={suggestions} fields={definitions.customFields} locale={locale} saving={saving} onAdd={(suggestion) => void addSuggestedField(suggestion)} />
      </div>
      {onTimes && <Suspense fallback={<LoadingState label={text(locale, "Loading menu times", "جارٍ تحميل أوقات القائمة")} />}>
        <MenuTimesPage businessId={businessId} pageId={pageId} locale={locale} pageLanguage={pageLanguage} draft={{ ...catalog, products }} plan={plan} hours={hours} timeZone={timeZone}
          open={view.time} onOpen={view.openTime} onClose={view.closeTime} typed={typedTime} apply={(change, said) => applyTimes((current) => ({ ...current, ...change(current) }), said)}
          onDirty={(dirty) => { windowTyped.current = dirty; }} />
      </Suspense>}
      {products.map((product, index) => (product.id === openProduct?.id || badCards.includes(product.id)) && <div key={product.id} hidden={product.id !== openProduct?.id}>
        <ProductPage businessId={businessId} pageId={pageId} locale={locale} pageLanguage={pageLanguage} currency={unit} product={product} products={products}
          categories={catalog.categories} fields={definitions.customFields} optionGroups={definitions.optionGroups} errors={validationErrors} saving={saving}
          onChange={changeProduct} onEdit={() => edited(product.id)} onEditGroup={(groupId) => setFlow({ productId: product.id, groupId })}
          photoTypes={catalog.photoTypes} boxes={boxes[product.id] ?? {}} onBoxes={(patch) => typeBoxes(product.id, patch)}
          place={{ at: mates.findIndex((entry) => entry.id === product.id), count: mates.length }} onMove={move}
          offer={offers.offers ? offerCell(offers.offerOf(product.id), product.priceMinor, locale, timeZone) : null} schedule={offers.offers ? offers.offerOf(product.id) : null}
          offerPays={offerPrice(offers.offerOf(product.id), product.priceMinor)} onOffer={() => offers.open(product.id)}
          unseenByGuests={unpublishedPage.current || unseen.current.has(product.id)} mayPublish={mayPublish}
          offerNote={offers.offerOf(product.id) && isOwnOffer(offers.offerOf(product.id)!) ? text(locale, "Its offer ends too.", "وسينتهي عرضه أيضًا.") : undefined}
          onBadNumber={(id, bad) => { if (bad) badNumbers.current.add(id); else badNumbers.current.delete(id); setBadCards((now) => bad === now.includes(id) ? now : bad ? [...now, id] : now.filter((entry) => entry !== id)); }}
          onDuplicate={() => { if (full) return setNotice(full); const copy = duplicateProduct(product, new Set(catalog.products.map((item) => item.productCode))); changeList("catalog.product.duplicate", [...products.slice(0, index + 1), copy, ...products.slice(index + 1)]); }}
          onDelete={() => remove(product)} />
      </div>)}
      {view.adding && !openProduct && <AddProductWindow businessId={businessId} pageId={pageId} locale={locale} pageLanguage={pageLanguage} currency={unit} value={newProduct}
        categories={catalog.categories} products={products} saving={saving} state={added} message={addMessage.text} problem={addMessage.problem} wrong={addMessage}
        onChange={(next) => { setAddMessage({ text: "", problem: false }); setNewProduct(next); }} onAdd={(close) => void addProduct(close)} onClose={view.close} onDirty={(dirty) => { windowTyped.current = dirty; }} />}
      {servedProduct && onList && servedLock === null && plan !== undefined && <Suspense fallback={null}>
        <ServedSheet key={servedProduct.id} businessId={businessId} pageId={pageId} locale={locale} pageLanguage={pageLanguage} product={servedProduct} categories={catalog.categories} times={catalog.menuTimes ?? []}
          plan={plan} timeZone={timeZone} making={view.time === "new"} onNewTime={() => view.openTime("new")} onMade={view.closeTime} typed={typedTime}
          onAddTime={(time) => applyTimes((current) => withTime(current, time), { en: `${time.name.en || time.name.ar} saved`, ar: `تم حفظ ${time.name.ar || time.name.en}` })}
          onSave={(chosen) => saveServed(servedProduct, chosen)} onClose={view.close} onDirty={(dirty) => { windowTyped.current = dirty; }} />
      </Suspense>}
      {categoryOpen && <CategorySheet businessId={businessId} pageId={pageId} locale={locale} pageLanguage={pageLanguage} categories={catalog.categories} products={products}
        category={catalog.categories.find((category) => category.id === categoryOpen.id) ?? null} saving={saving} onSave={saveCategories} onClose={() => setCategoryOpen(null)} onDirty={(dirty) => { windowTyped.current = dirty; }} />}
      {flow && openProduct?.id === flow.productId && <OptionFlow tour businessId={businessId} pageId={pageId} locale={locale} pageLanguage={pageLanguage} currency={unit}
        itemId={openProduct.id} itemName={nameOf(openProduct, locale)} products={products} options={openProduct.options} groupId={flow.groupId}
        onChange={(options) => { edited(openProduct.id); changeProduct({ ...openProduct, options }); }} onClose={() => setFlow(null)} onDirty={(dirty) => { windowTyped.current = dirty; }} />}
      <PublishBar locale={locale} mayPublish={mayPublish} statusShown={publishing || publishOutcome !== null}
        status={<CatalogPublishStatus businessId={businessId} pageId={pageId} locale={locale} publishing={publishing} outcome={publishOutcome} newerChanges={publishOutcome !== null && "sent" in publishOutcome && content(catalog) !== publishOutcome.sent} />}
        extra={onTimes ? mayMake(plan) && <NewButtons locale={locale} onOpen={view.openTime} />
          : openProduct && <Button type="button" variant="outline" data-help="catalog.product.options.add" className={addButton} onClick={() => setFlow({ productId: openProduct.id })}><Plus aria-hidden="true" />{text(locale, "Add to this item", "أضف إلى هذا الصنف")}</Button>}
        saved={barSave?.status === "saved" && !barSave.published} said={categoryGone?.[locale] ?? ""}
        undo={hold.held ? { name: hold.held.name, onUndo: () => { hold.undo(); setListed({ of: "catalog.product.delete.confirm", state: "undone" }); } } : times.undo ?? fromMenu.undo}
        save={toSave ? { state: barSave, disabled: saving || badIds().size > 0 || openTitleMissing, also: alsoSaved.map((product) => nameOf(product, locale)), problem: badIds().size ? text(locale, "Fix the number marked in red first.", "صحّح الرقم المحدد بالأحمر أولًا.") : openTitleMissing ? text(locale, "This item needs a name first.", "هذا الصنف يحتاج إلى اسم أولًا.") : "", onSave: () => void saves.run(saveKey, (refused) => saveDraft(catalog, refused)) } : null}
        publish={!unsavedMenu() && (menuWaiting || offerWaiting.length || publishing) ? { state: publishState, busy: publishing, disabled: saving || publishing, waiting: waitingLine(waiting, locale), onPublish: () => void publish() } : null} />
      {fromMenu.category && catalog.categories.some((category) => category.id === fromMenu.category) && <AddFromMenu businessId={businessId} pageId={pageId} locale={locale}
        category={catalog.categories.find((category) => category.id === fromMenu.category)!} categories={catalog.categories} products={products} saving={saving} error={fromMenu.error} onAdd={(ids) => void fromMenu.add(ids)} onClose={fromMenu.close} onDirty={(dirty) => { windowTyped.current = dirty; }} />}
      {sheetProduct && <OfferSheet businessId={businessId} pageId={pageId} locale={locale} currency={unit} product={sheetProduct} productName={productName}
        timeZone={timeZone} offer={offers.offerOf(sheetProduct.id)} choice={offers.choiceOf(sheetProduct)} onChoice={(choice) => offers.type(sheetProduct.id, choice)}
        busy={offers.busy || saving} error={offers.error} onClose={offers.close}
        onSave={() => { setPublishOutcome(null); setPublication({ state: "idle", of: null }); void hold.flush().then(() => offers.save(sheetProduct)); }} />}
    </>}
  </div></PhotoRoom.Provider>;
}

/** "5 items added to Breakfast", beside Undo. */
function addedWords(count: number, category: CatalogCategory): Record<Locale, string> {
  const ar = count >= 3 && count <= 10 ? "أضيفت" : "أضيف";
  return { en: `${enCount(count, "item")} added to ${category.title.en || category.title.ar}`,
    ar: `${ar} ${arCount(count, ["منتج واحد", "منتجان", "منتجات", "منتجًا"])} إلى ${category.title.ar || category.title.en}` };
}

/** What a save changed, by name, for the line that says what waits to be published. */
function changedNames(before: CatalogDraft, after: CatalogDraft, locale: Locale): string[] {
  const one = (product: CatalogProduct) => content({ categories: [], products: [product] });
  const stored = new Map(before.products.map((product) => [product.id, product]));
  const names = after.products.filter((product) => { const old = stored.get(product.id); return !old || one(old) !== one(product); }).map((product) => nameOf(product, locale));
  const kept = new Set(after.products.map((product) => product.id));
  for (const [id, product] of stored) if (!kept.has(id)) names.push(text(locale, `${nameOf(product, locale)} (deleted)`, `${nameOf(product, locale)} (محذوف)`));
  const untimed = (categories: CatalogCategory[]) => content({ categories: categories.map((category) => ({ ...category, times: null })), products: [] });
  if (untimed(before.categories) !== untimed(after.categories)) names.push(text(locale, "categories", "الفئات"));
  const followed = (draft: CatalogDraft) => JSON.stringify([tidy(draft.menuTimes ?? []), draft.categories.flatMap((category) => category.times?.length ? [[category.id, category.times]] : [])]);
  if (followed(before) !== followed(after)) names.push(text(locale, "menu times", "أوقات القائمة"));
  return names;
}

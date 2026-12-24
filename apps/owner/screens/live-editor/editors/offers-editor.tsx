// Owns bundle offers: title and description (with an optional Arabic copy of each), products, one fixed bundle price, owner-entered original price, sticker kind and text, card photo, list, and end actions.
// Excludes per-product discounts (catalog-products-editor.tsx) and schedule persistence (offers-api.ts); a bundle without its own photo uses the first product's photo.
// An offer's draft is replaced on every save, so the full product list is always sent. A product belongs to one offer at a time.
// A save keeps the window open on the list: guests get a running offer only at the next publish, so the list says so and
// offers to show the Publish button; a later offer's card says when it starts.
import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { EyeOff, Plus } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { Input } from "@/apps/shared/components/ui/input";
import { OwnerConflictError } from "@/apps/owner/api";
import { asError } from "@/apps/owner/ui";
import { pick } from "../copy";
import { loadCatalog, type CatalogState } from "./catalog-api";
import { Chips, Field } from "./controls";
import { TEXT_LIMITS, offerDescriptionMax } from "../text-limits";
import { EditorFooter } from "./editor-footer";
import { OfferCard, offerStartsLine } from "./offer-card";
import type { EditorContext } from "./photo-picker";
import { endOffer, listOffers, offerWindowFor, readOfferPage, saveOffer, type OfferBadge, type OfferPage, type OfferSchedule } from "./offers-api";
import { currencyLabel } from "./currency";
import { followDone } from "./done-result";
import { PhotoPicker } from "./photo-picker";
import { OptionGroupsEditor, optionDraftsFrom, optionsFrom, type OptionDraft } from "./option-groups-editor";
import { OFFER_STICKER_TEXT_MAX, defaultOfferStickerText, isOfferStickerKind, parseOfferStickerText, type OfferStickerText } from "@/workers/phase1-foundation/src/domain/offer-stickers";
import { plainDigits, priceHint, priceProblem, readHundredths, readWhole } from "@/apps/owner/number-text";

type Props = {
  ctx: EditorContext;
  /** An offer ended: close and reload, as other editors do. */
  onSaved: () => void;
  /** An offer was saved and the window stays: reload the page behind it. */
  onChanged: () => void;
  /** Close the window and point at the editor's Publish button. */
  onShowPublish: () => void;
  onCancel: () => void;
};
type Editing = {
  offer: OfferSchedule | null; productIds: string[]; query: string; title: string; description: string; titleAr: string; descriptionAr: string; price: string;
  /** Original price as typed; empty means none, so no struck-through price or discount badge is shown. */
  priceBefore: string; badge: OfferBadge; stickerText: OfferStickerText; stickerAssetId: string | undefined; imageAssetId: string | undefined;
  /** Ids from OFFER_TAGS, picked as chips. */
  tags: string[];
  /** Preparation time in minutes as typed; empty means no "Ready in" fact. */
  readyMinutes: string;
  /** The bundle's own option groups, edited with the product option-group form. */
  groups: OptionDraft[];
};

/** Tags an owner picks for a bundle's item window; both languages are stored with the offer. */
export const OFFER_TAGS = [
  { id: "combo", en: "Combo", ar: "كومبو" },
  { id: "family", en: "Family", ar: "عائلي" },
  { id: "share", en: "Share", ar: "للمشاركة" },
  { id: "breakfast", en: "Breakfast", ar: "فطور" },
] as const;
export const READY_IN_LABEL = { en: "Ready in", ar: "جاهز خلال" } as const;

/** Why the bundle's "Ready in" box cannot be used, or null (an empty box is fine). */
function readyMinutesProblem(typed: string, locale: "en" | "ar"): string | null {
  const minutes = readWhole(typed);
  return minutes === null || (minutes !== undefined && minutes >= 1 && minutes <= 999) ? null
    : pick(locale, "Enter the preparation time in minutes, from 1 to 999.", "أدخل مدة التحضير بالدقائق، من 1 إلى 999.");
}

export function bundleDraftFrom(value: Pick<Editing, "productIds" | "title" | "description" | "price"> & Partial<Pick<Editing, "titleAr" | "descriptionAr" | "badge" | "stickerAssetId" | "priceBefore" | "stickerText" | "imageAssetId" | "tags" | "readyMinutes" | "groups">>, locale: "en" | "ar", badge: OfferSchedule["draft"]["badge"] = value.badge ?? null): OfferSchedule["draft"] {
  const title = value.title.trim();
  // NaN (not a clear number) fails the checks below.
  const priceMinor = readHundredths(value.price) ?? Number.NaN;
  if (!title) throw new Error(pick(locale, "Enter an offer title.", "أدخل عنوان العرض."));
  if (title.length > TEXT_LIMITS.offerTitle.max) throw new Error(pick(locale, `Use at most ${TEXT_LIMITS.offerTitle.max} characters for the title.`, `استخدم ${TEXT_LIMITS.offerTitle.max} حرفًا للعنوان كحد أقصى.`));
  // A two-line title leaves one line for the description on the offer card.
  const descriptionMax = offerDescriptionMax(title);
  if (value.description.trim().length > descriptionMax) throw new Error(descriptionMax < TEXT_LIMITS.offerDescription.max
    ? pick(locale, `With a two-line title, keep the description to ${descriptionMax} characters, or shorten the title to 14.`, `مع عنوان من سطرين، اجعل الوصف ${descriptionMax} حرفًا، أو اختصر العنوان إلى 14.`)
    : pick(locale, `Use at most ${descriptionMax} characters for the description.`, `استخدم ${descriptionMax} حرفًا للوصف كحد أقصى.`));
  // The Arabic copy is optional (empty: the Arabic page shows the title above) and follows the same limits.
  const titleAr = (value.titleAr ?? "").trim();
  const descriptionAr = (value.descriptionAr ?? "").trim();
  if (titleAr.length > TEXT_LIMITS.offerTitle.max) throw new Error(pick(locale, `Use at most ${TEXT_LIMITS.offerTitle.max} characters for the Arabic title.`, `استخدم ${TEXT_LIMITS.offerTitle.max} حرفًا للعنوان العربي كحد أقصى.`));
  const descriptionArMax = offerDescriptionMax(titleAr);
  if (descriptionAr.length > descriptionArMax) throw new Error(pick(locale, `Use at most ${descriptionArMax} characters for the Arabic description.`, `استخدم ${descriptionArMax} حرفًا للوصف العربي كحد أقصى.`));
  if (value.productIds.length === 0 || value.productIds.length > 50 || !Number.isFinite(priceMinor) || priceMinor <= 0 || priceMinor > 100_000_000) throw new Error(pick(locale, "Choose products and enter a bundle price above 0.", "اختر المنتجات وأدخل سعر حزمة أكبر من 0."));
  const before = readHundredths(value.priceBefore ?? "");
  if (before === undefined) throw new Error(priceHint(locale));
  const priceBefore = before ?? undefined;
  if (priceBefore !== undefined && (priceBefore <= priceMinor || priceBefore > 100_000_000)) throw new Error(pick(locale, "The original price must be higher than the bundle price.", "يجب أن يكون السعر الأصلي أعلى من سعر الحزمة."));
  let stickerText: OfferStickerText | undefined;
  if (isOfferStickerKind(badge)) {
    stickerText = parseOfferStickerText(value.stickerText) ?? undefined;
    if (!stickerText) throw new Error(pick(locale, `Enter the sticker text in English and Arabic, up to ${OFFER_STICKER_TEXT_MAX} characters each.`, `أدخل نص الشارة بالإنجليزية والعربية، حتى ${OFFER_STICKER_TEXT_MAX} حرفًا لكل لغة.`));
  }
  const tags = (value.tags ?? []).map((id) => OFFER_TAGS.find((tag) => tag.id === id)).filter((tag) => tag !== undefined);
  const readyProblem = readyMinutesProblem(value.readyMinutes ?? "", locale);
  if (readyProblem) throw new Error(readyProblem);
  const readyMinutes = readWhole(value.readyMinutes ?? "") ?? null;
  const facts = readyMinutes === null ? [] : [{ label: { ...READY_IN_LABEL }, value: { en: `${readyMinutes} min`, ar: `${readyMinutes} دقيقة` } }];
  const details = tags.length || facts.length ? {
    ...(tags.length ? { tags: tags.map(({ en, ar }) => ({ en, ar })) } : {}),
    ...(facts.length ? { facts } : {}),
  } : undefined;
  const options = optionsFrom(value.groups ?? [], locale);
  if (!options) throw new Error(pick(locale, "Each option needs a name and at least one choice.", "يحتاج كل خيار إلى اسم وخيار واحد على الأقل."));
  return {
    productIds: value.productIds, discount: { type: "price", value: priceMinor }, badge, title,
    ...(value.description.trim() ? { description: value.description.trim() } : {}),
    ...(titleAr ? { titleAr } : {}),
    ...(descriptionAr ? { descriptionAr } : {}),
    ...(priceBefore !== undefined ? { priceMinorBefore: priceBefore } : {}),
    ...(stickerText ? { stickerText } : {}),
    ...(value.stickerAssetId && badge === "sticker" ? { stickerAssetId: value.stickerAssetId } : {}),
    ...(value.imageAssetId ? { imageAssetId: value.imageAssetId } : {}),
    ...(details ? { details } : {}),
    ...(options.length ? { options } : {}),
  };
}

/**
 * The message for products the draft shares with another running offer, or null. The owner removes them there (or ends
 * that offer) first, so no offer is ever left with text and a price that no longer match its items.
 */
export function offerConflict(productIds: readonly string[], window: { startsAtUtc: string; endsAtUtc: string }, offers: readonly Pick<OfferSchedule, "id" | "draft" | "startsAtUtc" | "endsAtUtc">[], editingId: string | null, productName: (id: string) => string, locale: "en" | "ar"): string | null {
  const start = Date.parse(window.startsAtUtc);
  const end = Date.parse(window.endsAtUtc);
  for (const other of offers) {
    if (other.id === editingId) continue;
    // as the server checks it (schedules.ts hasScheduleOverlap): only offers whose times overlap share products
    const otherStart = other.startsAtUtc ? Date.parse(other.startsAtUtc) : -Infinity;
    const otherEnd = other.endsAtUtc ? Date.parse(other.endsAtUtc) : Infinity;
    if (!(otherStart < end && otherEnd > start)) continue;
    const shared = other.draft.productIds.filter((id) => productIds.includes(id));
    if (shared.length === 0) continue;
    const names = shared.map(productName).join(pick(locale, ", ", "، "));
    const offerName = other.draft.title || other.draft.productIds.map(productName).join(pick(locale, " + ", " + "));
    return pick(locale,
      `${names} is already in the offer "${offerName}". Remove it there or end that offer first, so its text and price still match.`,
      `${names} موجود بالفعل في عرض "${offerName}". أزله من هناك أو أنهِ ذلك العرض أولًا، حتى يبقى نصه وسعره مطابقين.`);
  }
  return null;
}

/** The "Ready in" minutes saved on an offer, as the owner typed them; empty when the offer has none. */
function readyMinutesOf(offer: OfferSchedule | null): string {
  const fact = offer?.draft.details?.facts?.find((entry) => entry.label.en === READY_IN_LABEL.en);
  return fact?.value.en?.match(/^\d+/)?.[0] ?? "";
}

export function OffersEditor({ ctx, onSaved, onChanged, onShowPublish, onCancel }: Props) {
  const { locale } = ctx;
  const unit = currencyLabel(ctx.currency, locale);
  const [catalog, setCatalog] = useState<CatalogState | null>(null);
  const [offers, setOffers] = useState<OfferSchedule[] | null>(null);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Which card is asking before its offer ends (one at a time), and that answer's request.
  const [asking, setAsking] = useState<{ id: string; error: string | null } | null>(null);
  const [ending, setEnding] = useState(false);
  const endRequest = useRef(false);
  // Which form is open: a save that answers after the owner left it must not close the next one.
  const formOpened = useRef(0);
  const [page, setPage] = useState<OfferPage>({ neverPublished: false, timezone: "Africa/Cairo" });
  // True right after a running offer was saved, until the next change in this window.
  const [unseen, setUnseen] = useState(false);
  const unseenLine = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([loadCatalog(ctx), listOffers(ctx), readOfferPage(ctx)])
      .then(([value, list, facts]) => { if (!cancelled) { setCatalog(value); setOffers(list); setPage(facts); } })
      .catch((reason: unknown) => { if (!cancelled) setError(asError(reason).message); });
    return () => { cancelled = true; };
    // Loads once per opened editor; the screen remounts it for each open.
  }, []);

  // The Done button that had the focus is gone: the line takes it, and is read out.
  useEffect(() => { if (unseen) unseenLine.current?.focus(); }, [unseen]);

  if (!catalog || !offers) return error ? <p role="alert" className="px-4 py-4 text-sm text-destructive">{error}</p> : <p role="status" className="px-4 py-4 text-sm text-muted-foreground">{pick(locale, "Loading offers", "جار تحميل العروض")}</p>;

  const productName = (id: string) => {
    const product = catalog.products.find((entry) => entry.id === id);
    return product ? product.title[locale] || product.title.en || product.title.ar : id;
  };
  const summary = (offer: OfferSchedule) => offer.draft.discount.type === "percent" ? `-${offer.draft.discount.value}%`
    : offer.draft.discount.type === "price" ? pick(locale, "Bundle price", "سعر الحزمة") : pick(locale, "Amount off", "قيمة الخصم");

  function startEdit(offer: OfferSchedule | null) {
    formOpened.current += 1;
    setError(null);
    setUnseen(false);
    setAsking(null);
    const productIds = offer?.draft.productIds ?? [];
    const badge = offer?.draft.badge ?? "discount";
    setEditing({
      offer, productIds, query: "", title: offer?.draft.title ?? "", description: offer?.draft.description ?? "",
      titleAr: offer?.draft.titleAr ?? "", descriptionAr: offer?.draft.descriptionAr ?? "",
      price: offer?.draft.discount.type === "price" ? String(offer.draft.discount.value / 100) : "",
      priceBefore: offer?.draft.priceMinorBefore === undefined ? "" : String(offer.draft.priceMinorBefore / 100),
      badge, stickerText: offer?.draft.stickerText ?? defaultOfferStickerText(isOfferStickerKind(badge) ? badge : "discount"),
      stickerAssetId: offer?.draft.stickerAssetId, imageAssetId: offer?.draft.imageAssetId,
      tags: OFFER_TAGS.filter((tag) => offer?.draft.details?.tags?.some((saved) => saved.en === tag.en)).map((tag) => tag.id),
      readyMinutes: readyMinutesOf(offer),
      groups: optionDraftsFrom(offer?.draft.options ?? [], locale),
    });
  }

  const setGroups: Dispatch<SetStateAction<OptionDraft[]>> = (next) => setEditing((current) => current && {
    ...current, groups: typeof next === "function" ? next(current.groups) : next,
  });

  function toggleTag(id: string) {
    if (!editing) return;
    setEditing({ ...editing, tags: editing.tags.includes(id) ? editing.tags.filter((entry) => entry !== id) : [...editing.tags, id] });
  }

  /** Changing the sticker kind resets its text to that kind's default in both languages. */
  function chooseBadge(badge: OfferBadge) {
    if (!editing) return;
    setEditing({ ...editing, badge, stickerText: isOfferStickerKind(badge) ? defaultOfferStickerText(badge) : editing.stickerText });
  }

  function toggleProduct(id: string) {
    if (!editing) return;
    const selected = editing.productIds.includes(id);
    if (!selected && editing.productIds.length >= 50) return setError(pick(locale, "An offer can hold up to 50 products.", "يمكن أن يضم العرض حتى 50 منتجًا."));
    setError(null);
    setEditing({ ...editing, productIds: selected ? editing.productIds.filter((entry) => entry !== id) : [...editing.productIds, id] });
  }

  async function save() {
    if (!editing) return false;
    const refuse = (message: string) => { setError(message); return false; };
    let draft: OfferSchedule["draft"];
    try {
      draft = bundleDraftFrom(editing, locale);
    } catch (reason) {
      return refuse(asError(reason).message);
    }
    // A product can be in one offer only. Saving used to take it out of the other offer silently, which left that offer's
    // title, description and price describing items it no longer had; now the owner chooses what to change.
    const now = new Date();
    const offerWindow = offerWindowFor(editing.offer, undefined, now);
    const conflict = offerConflict(draft.productIds, offerWindow, offers!, editing.offer?.id ?? null, productName, locale);
    if (conflict) return refuse(conflict);
    const form = formOpened.current;
    try {
      await saveOffer(ctx, editing.offer, draft);
    } catch (reason) {
      return refuse(reason instanceof OwnerConflictError
        ? pick(locale, "Offers changed in another tab. Close and open them again.", "تغيرت العروض في تبويب آخر. أغلقها وافتحها مرة أخرى.")
        : asError(reason).message);
    }
    try {
      setOffers(await listOffers(ctx));
    } catch {
      // Saved, but the list cannot be shown as it is now: close, as before.
      onSaved();
      return true;
    }
    onChanged();
    if (formOpened.current !== form) return true;
    setEditing(null);
    setUnseen(Date.parse(offerWindow.startsAtUtc) <= now.getTime());
    return true;
  }

  /** A card asks, or stops asking; not while an offer is ending. */
  function ask(id: string | null) {
    if (endRequest.current) return;
    setError(null);
    setAsking(id === null ? null : { id, error: null });
  }

  async function end(offer: OfferSchedule) {
    if (endRequest.current) return;
    endRequest.current = true;
    setEnding(true);
    setAsking({ id: offer.id, error: null });
    try {
      // The window closes once the offer has ended, so a lesson is told through the window's report.
      const request = endOffer(ctx, offer);
      followDone(request.then(() => true), "offers.end.confirm");
      await request;
      onSaved();
    } catch (reason) {
      endRequest.current = false;
      setEnding(false);
      setAsking({ id: offer.id, error: asError(reason).message });
    }
  }

  if (editing) {
    const query = editing.query.trim().toLowerCase();
    const shown = catalog.products.filter((product) => {
      const name = productName(product.id).toLowerCase();
      return (!query || name.includes(query)) || editing.productIds.includes(product.id);
    });
    const priceError = priceProblem(editing.price, locale), beforeError = priceProblem(editing.priceBefore, locale), readyError = readyMinutesProblem(editing.readyMinutes, locale);
    return (
      <>
        <div data-help="offers.form" className="min-h-0 flex-1 overflow-y-auto grid gap-4 px-4 py-4">
          <Field id="bundle-title" label={pick(locale, "Title", "العنوان")} counter={{ value: editing.title, max: TEXT_LIMITS.offerTitle.max }}><Input id="bundle-title" value={editing.title} maxLength={TEXT_LIMITS.offerTitle.max} onChange={(event) => setEditing({ ...editing, title: event.target.value })} className="min-h-11" /></Field>
          <Field id="bundle-description" label={pick(locale, "Description", "الوصف")} counter={{ value: editing.description, max: offerDescriptionMax(editing.title) }}><Input id="bundle-description" value={editing.description} maxLength={TEXT_LIMITS.offerDescription.max} onChange={(event) => setEditing({ ...editing, description: event.target.value })} className="min-h-11" /></Field>
          <Field id="bundle-title-ar" label={pick(locale, "Title (Arabic, optional)", "العنوان (عربي، اختياري)")} counter={{ value: editing.titleAr, max: TEXT_LIMITS.offerTitle.max }}><Input id="bundle-title-ar" dir="rtl" value={editing.titleAr} maxLength={TEXT_LIMITS.offerTitle.max} onChange={(event) => setEditing({ ...editing, titleAr: event.target.value })} className="min-h-11" /></Field>
          <Field id="bundle-description-ar" label={pick(locale, "Description (Arabic, optional)", "الوصف (عربي، اختياري)")} counter={{ value: editing.descriptionAr, max: offerDescriptionMax(editing.titleAr) }}><Input id="bundle-description-ar" dir="rtl" value={editing.descriptionAr} maxLength={TEXT_LIMITS.offerDescription.max} onChange={(event) => setEditing({ ...editing, descriptionAr: event.target.value })} className="min-h-11" /></Field>
          <Field id="offer-search" label={pick(locale, "Products", "المنتجات")} hint={pick(locale, "Tap to add or remove. Search by name.", "اضغط للإضافة أو الإزالة. ابحث بالاسم.")}>
            <Input id="offer-search" type="search" value={editing.query} onChange={(event) => setEditing({ ...editing, query: event.target.value })} className="min-h-11" />
          </Field>
          <Chips
            help="offers.products"
            label={pick(locale, "Products in this offer", "المنتجات في هذا العرض")}
            selected={editing.productIds}
            options={shown.map((product) => ({ value: product.id, label: productName(product.id) }))}
            onToggle={toggleProduct}
          />
          <Field id="bundle-price" label={pick(locale, `Bundle price (${unit})`, `سعر الحزمة (${unit})`)} {...(priceError ? { error: priceError } : {})}><Input id="bundle-price" inputMode="decimal" value={editing.price} aria-invalid={Boolean(priceError)} onChange={(event) => setEditing({ ...editing, price: plainDigits(event.target.value) })} className="min-h-11" /></Field>
          <Field id="bundle-price-before" label={pick(locale, `Original price (${unit}, optional)`, `السعر الأصلي (${unit}، اختياري)`)} hint={pick(locale, "Shown crossed out with the discount. Leave empty for no discount.", "يظهر مشطوبًا مع نسبة الخصم. اتركه فارغًا بلا خصم.")} {...(beforeError ? { error: beforeError } : {})}><Input id="bundle-price-before" inputMode="decimal" value={editing.priceBefore} aria-invalid={Boolean(beforeError)} onChange={(event) => setEditing({ ...editing, priceBefore: plainDigits(event.target.value) })} className="min-h-11" /></Field>
          <Chips
            label={pick(locale, "Tags in the item window", "الوسوم في نافذة العنصر")}
            selected={editing.tags}
            options={OFFER_TAGS.map((tag) => ({ value: tag.id, label: locale === "en" ? tag.en : tag.ar }))}
            onToggle={toggleTag}
          />
          <Field id="bundle-ready-in" label={pick(locale, "Ready in (optional)", "الجاهزية خلال (اختياري)")} hint={pick(locale, "Guests see roughly how long this offer takes to prepare. Leave empty to hide it.", "يرى العميل المدة التقريبية لتجهيز العرض. اتركه فارغًا لإخفائها.")} {...(readyError ? { error: readyError } : {})}><div className="flex items-center gap-2"><Input id="bundle-ready-in" inputMode="numeric" value={editing.readyMinutes} aria-invalid={Boolean(readyError)} onChange={(event) => setEditing({ ...editing, readyMinutes: plainDigits(event.target.value) })} className="min-h-11 w-24" /><span className="text-sm text-muted-foreground">{pick(locale, "minutes", "دقيقة")}</span></div></Field>
          <OptionGroupsEditor locale={locale} groups={editing.groups} setGroups={setGroups} items={catalog.products} includedByDefault />
          <Field id="offer-sticker-kind" label={pick(locale, "Sticker", "الشارة")}><select id="offer-sticker-kind" className="min-h-11 rounded-md border bg-background px-3" value={editing.badge} onChange={(event) => chooseBadge(event.target.value as OfferBadge)}><option value="discount">{pick(locale, "% OFF", "خصم %")}</option><option value="family">{pick(locale, "FAMILY DEAL", "عرض عائلي")}</option><option value="limited">{pick(locale, "LIMITED", "محدود")}</option><option value="new">{pick(locale, "NEW", "جديد")}</option><option value="combo">{pick(locale, "COMBO", "كومبو")}</option><option value="sticker">{pick(locale, "Sticker image", "صورة الشارة")}</option></select></Field>
          {isOfferStickerKind(editing.badge) && (
            <div className="grid grid-cols-2 gap-3">
              <Field id="sticker-text-en" label={pick(locale, "Sticker text (English)", "نص الشارة (إنجليزي)")}><Input id="sticker-text-en" value={editing.stickerText.en} maxLength={OFFER_STICKER_TEXT_MAX} onChange={(event) => setEditing({ ...editing, stickerText: { ...editing.stickerText, en: event.target.value } })} className="min-h-11" /></Field>
              <Field id="sticker-text-ar" label={pick(locale, "Sticker text (Arabic)", "نص الشارة (عربي)")}><Input id="sticker-text-ar" dir="rtl" value={editing.stickerText.ar} maxLength={OFFER_STICKER_TEXT_MAX} onChange={(event) => setEditing({ ...editing, stickerText: { ...editing.stickerText, ar: event.target.value } })} className="min-h-11" /></Field>
            </div>
          )}
          {editing.badge === "sticker" && <PhotoPicker ctx={ctx} slot="sticker" label={pick(locale, "Sticker image", "صورة الشارة")} image={editing.stickerAssetId ? { src: "", mediaAssetId: editing.stickerAssetId, alt: pick(locale, "Offer sticker", "شارة العرض") } : null} alt={pick(locale, "Offer sticker", "شارة العرض")} onChange={(image) => setEditing({ ...editing, stickerAssetId: image.mediaAssetId })} />}
          <PhotoPicker ctx={ctx} slot="offer" label={pick(locale, "Offer photo (optional, otherwise the first product's photo)", "صورة العرض (اختياري، وإلا فصورة أول منتج)")} image={editing.imageAssetId ? { src: "", mediaAssetId: editing.imageAssetId, alt: pick(locale, "Offer", "العرض") } : null} alt={pick(locale, "Offer", "العرض")} onChange={(image) => setEditing({ ...editing, imageAssetId: image.mediaAssetId })} />
        </div>
        <EditorFooter locale={locale} error={null} failure={error ? { message: error } : null} canDelete={false} onCancel={() => setEditing(null)} onDone={save} onDelete={() => undefined} />
      </>
    );
  }

  return (
    <div data-help="offers.list" className="grid gap-3 px-4 py-4">
      {!catalog.products.length && <span data-help="offers.no-products" className="sr-only" />}
      {unseen && (
        <div ref={unseenLine} tabIndex={-1} role="status" className="grid justify-items-start gap-1 outline-none">
          <p className="flex items-start gap-2 text-sm font-medium"><EyeOff aria-hidden="true" className="mt-0.5 size-4 shrink-0" /><span>{pick(locale, "Guests don’t see it yet. Publish when you’re ready.", "العملاء لسه مش شايفينه. انشر لما تبقى جاهز.")}</span></p>
          <Button type="button" variant="link" className="ms-4 h-auto min-h-11 whitespace-normal text-start font-semibold underline" onClick={onShowPublish}>{pick(locale, "Show me the Publish button", "وريني زرار النشر")}</Button>
        </div>
      )}
      {offers.length === 0 && <p data-help="offers.none" className="text-sm text-muted-foreground">{pick(locale, "No offers yet.", "لا توجد عروض بعد.")}</p>}
      {offers.map((offer) => {
        const names = offer.draft.productIds.map(productName).join(pick(locale, ", ", "، "));
        return (
          <OfferCard key={offer.id} locale={locale} offer={offer} name={offer.draft.title || names} products={offer.draft.title ? names : ""} summary={summary(offer)}
            starts={offerStartsLine(offer, page, locale)} asking={asking?.id === offer.id} ending={ending} error={asking?.id === offer.id ? asking.error : null}
            onEdit={offer.draft.discount.type === "price" ? () => startEdit(offer) : undefined}
            onAsk={() => ask(offer.id)} onKeep={() => ask(null)} onEnd={() => void end(offer)} />
        );
      })}
      <Button type="button" variant="outline" data-help="offers.add" className="min-h-11" onClick={() => startEdit(null)}>
        <Plus aria-hidden="true" />
        {pick(locale, "Add offer", "إضافة عرض")}
      </Button>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <div className="flex justify-end">
        <Button type="button" variant="ghost" className="min-h-11" onClick={onCancel}>{pick(locale, "Close", "إغلاق")}</Button>
      </div>
    </div>
  );
}

// Owns what the offer card edits (a fixed-price bundle), how a saved offer becomes that form and back, the old price
// worked out from the items, and the lines for what comes with the offer and is not on the menu.
// Pure; the screens are offers-editor.tsx and offer-form.tsx.
import { plainDigits, priceHint, readHundredths, readWhole } from "@/apps/owner/number-text";
import type { CatalogOption, CatalogProduct, Localized } from "@/apps/owner/screens/catalog/catalog-model";
import { isOneProductOffer } from "@/workers/phase1-foundation/src/domain/offer-kind";
import { OFFER_STICKER_TEXT_MAX, defaultOfferStickerText, isOfferStickerKind, parseOfferStickerText, type OfferStickerText } from "@/workers/phase1-foundation/src/domain/offer-stickers";
import { pick, type Locale } from "../copy";
import { TEXT_LIMITS, offerDescriptionMax } from "../text-limits";
import { comboNames } from "./offer-combo";
import type { OfferBadge, OfferDraft, OfferSchedule } from "./offers-api";

export type OfferLine = Partial<Localized>;
/** The customer page's limits for the "Includes" list (domain/catalog-validation.ts). */
export const INCLUDES_MAX = 12;
export const INCLUDE_TEXT_MAX = 80;

export type Editing = {
  offer: OfferSchedule | null; productIds: string[]; title: string; description: string; titleAr: string; descriptionAr: string; price: string;
  /** The crossed-out price as typed, read only while `autoBefore` is off; empty means none. */
  priceBefore: string;
  /** The crossed-out price is what the items cost bought one by one. */
  autoBefore: boolean;
  /** The name and the sticker follow the items picked: a new offer, until the owner changes them. */
  autoTitle: boolean; autoBadge: boolean;
  badge: OfferBadge; stickerText: OfferStickerText; stickerAssetId: string | undefined;
  imageAssetId: string | undefined; imageType?: "image/avif" | "image/webp" | undefined;
  /** Ids from OFFER_TAGS. */
  tags: string[];
  /** Preparation time in minutes as typed; empty means no "Ready in" fact. */
  readyMinutes: string;
  /** The bundle's own option groups, in the stored shape. */
  options: CatalogOption[];
  /** What comes with the offer and is not on the menu ("Free biscuit"). */
  lines: OfferLine[];
  /** A new end as the date box holds it; empty keeps the offer's own (7 days for a new one). */
  endsAt: string;
};

/** Tags an owner picks for a bundle's item window; both languages are stored with the offer. */
export const OFFER_TAGS = [
  { id: "combo", en: "Combo", ar: "كومبو" },
  { id: "family", en: "Family", ar: "عائلي" },
  { id: "share", en: "Share", ar: "للمشاركة" },
  { id: "breakfast", en: "Breakfast", ar: "فطور" },
] as const;

export const READY_IN_LABEL = { en: "Ready in", ar: "جاهز خلال" } as const;

/** Why a save was refused, and which part of the card holds what is wrong. */
export class DraftError extends Error {
  constructor(message: string, readonly at: "card" | "items" | "more") { super(message); }
}

/** Why the bundle's "Ready in" box cannot be used, or null (an empty box is fine). */
export function readyMinutesProblem(typed: string, locale: Locale): string | null {
  const minutes = readWhole(typed);
  return minutes === null || (minutes !== undefined && minutes >= 1 && minutes <= 999) ? null
    : pick(locale, "Enter the preparation time in minutes, from 1 to 999.", "أدخل مدة التحضير بالدقائق، من 1 إلى 999.");
}

export function bundleDraftFrom(value: Pick<Editing, "productIds" | "title" | "description" | "price"> & Partial<Pick<Editing, "titleAr" | "descriptionAr" | "badge" | "stickerAssetId" | "priceBefore" | "stickerText" | "imageAssetId" | "tags" | "readyMinutes" | "options">>, locale: Locale, badge: OfferDraft["badge"] = value.badge ?? null): OfferDraft {
  // A name typed only in the Arabic box is the offer's name.
  const title = value.title.trim() || (value.titleAr ?? "").trim();
  // NaN (not a clear number) fails the checks below.
  const priceMinor = readHundredths(value.price) ?? Number.NaN;
  if (!title) throw new DraftError(pick(locale, "Type the offer name.", "اكتب اسم العرض."), "more");
  if (title.length > TEXT_LIMITS.offerTitle.max) throw new DraftError(pick(locale, `Use at most ${TEXT_LIMITS.offerTitle.max} characters for the title.`, `استخدم ${TEXT_LIMITS.offerTitle.max} حرفًا للعنوان كحد أقصى.`), "more");
  // A two-line title leaves one line for the description on the offer card.
  const descriptionMax = offerDescriptionMax(title);
  if (value.description.trim().length > descriptionMax) throw new DraftError(descriptionMax < TEXT_LIMITS.offerDescription.max
    ? pick(locale, `With a two-line title, keep the description to ${descriptionMax} characters, or shorten the title to 14.`, `مع عنوان من سطرين، اجعل الوصف ${descriptionMax} حرفًا، أو اختصر العنوان إلى 14.`)
    : pick(locale, `Use at most ${descriptionMax} characters for the description.`, `استخدم ${descriptionMax} حرفًا للوصف كحد أقصى.`), "more");
  // The Arabic copy is optional (empty: the Arabic page shows the title above) and follows the same limits.
  const titleAr = (value.titleAr ?? "").trim();
  const descriptionAr = (value.descriptionAr ?? "").trim();
  if (titleAr.length > TEXT_LIMITS.offerTitle.max) throw new DraftError(pick(locale, `Use at most ${TEXT_LIMITS.offerTitle.max} characters for the Arabic title.`, `استخدم ${TEXT_LIMITS.offerTitle.max} حرفًا للعنوان العربي كحد أقصى.`), "more");
  const descriptionArMax = offerDescriptionMax(titleAr);
  if (descriptionAr.length > descriptionArMax) throw new DraftError(pick(locale, `Use at most ${descriptionArMax} characters for the Arabic description.`, `استخدم ${descriptionArMax} حرفًا للوصف العربي كحد أقصى.`), "more");
  if (value.productIds.length === 0 || value.productIds.length > 50 || !Number.isFinite(priceMinor) || priceMinor <= 0 || priceMinor > 100_000_000) throw new DraftError(pick(locale, "Choose products and enter a bundle price above 0.", "اختر المنتجات وأدخل سعر حزمة أكبر من 0."), value.productIds.length === 0 ? "items" : "card");
  const before = readHundredths(value.priceBefore ?? "");
  if (before === undefined) throw new DraftError(priceHint(locale), "more");
  const priceBefore = before ?? undefined;
  if (priceBefore !== undefined && (priceBefore <= priceMinor || priceBefore > 100_000_000)) throw new DraftError(pick(locale, "The original price must be higher than the bundle price.", "يجب أن يكون السعر الأصلي أعلى من سعر الحزمة."), "more");
  let stickerText: OfferStickerText | undefined;
  if (isOfferStickerKind(badge)) {
    stickerText = parseOfferStickerText(value.stickerText) ?? undefined;
    if (!stickerText) throw new DraftError(pick(locale, `Enter the sticker text in English and Arabic, up to ${OFFER_STICKER_TEXT_MAX} characters each.`, `أدخل نص الشارة بالإنجليزية والعربية، حتى ${OFFER_STICKER_TEXT_MAX} حرفًا لكل لغة.`), "more");
  }
  const tags = (value.tags ?? []).map((id) => OFFER_TAGS.find((tag) => tag.id === id)).filter((tag) => tag !== undefined);
  const readyProblem = readyMinutesProblem(value.readyMinutes ?? "", locale);
  if (readyProblem) throw new DraftError(readyProblem, "more");
  const readyMinutes = readWhole(value.readyMinutes ?? "") ?? null;
  const facts = readyMinutes === null ? [] : [{ label: { ...READY_IN_LABEL }, value: { en: `${readyMinutes} min`, ar: `${readyMinutes} دقيقة` } }];
  const details = tags.length || facts.length ? {
    ...(tags.length ? { tags: tags.map(({ en, ar }) => ({ en, ar })) } : {}),
    ...(facts.length ? { facts } : {}),
  } : undefined;
  const options = value.options ?? [];
  if (options.some((option) => !(option.title.en?.trim() || option.title.ar?.trim()) || !option.values.length)) {
    throw new DraftError(pick(locale, "Each option needs a name and at least one choice.", "يحتاج كل خيار إلى اسم وخيار واحد على الأقل."), "card");
  }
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

/** What the items cost bought one by one, or null when one of them has no price or is gone from the menu. */
export function itemsSum(productIds: readonly string[], products: readonly CatalogProduct[]): number | null {
  let sum = 0;
  for (const id of productIds) {
    const price = products.find((product) => product.id === id)?.priceMinor;
    if (price === null || price === undefined) return null;
    sum += price;
  }
  return productIds.length ? sum : null;
}

/** The crossed-out price the card shows and saves: the items' own cost when it is above the offer's, else what was typed. */
export function oldPrice(editing: Editing, products: readonly CatalogProduct[]): number | null {
  if (!editing.autoBefore) return readHundredths(editing.priceBefore) ?? null;
  const sum = itemsSum(editing.productIds, products), price = readHundredths(editing.price);
  return sum !== null && typeof price === "number" && sum > price ? sum : null;
}

const itemLine = (product: CatalogProduct | undefined): OfferLine => {
  const en = product?.title.en?.trim().slice(0, INCLUDE_TEXT_MAX), ar = product?.title.ar?.trim().slice(0, INCLUDE_TEXT_MAX);
  return { ...(en ? { en } : {}), ...(ar ? { ar } : {}) };
};
const itemLines = (productIds: readonly string[], products: readonly CatalogProduct[]) =>
  productIds.map((id) => itemLine(products.find((product) => product.id === id))).filter((line) => line.en || line.ar);

/** The stored "Includes" lines that are not the name of one of the offer's items. */
function extraLines(includes: readonly OfferLine[], productIds: readonly string[], products: readonly CatalogProduct[]): OfferLine[] {
  const names = itemLines(productIds, products);
  return includes.filter((line) => !names.some((name) => (line.en && line.en === name.en) || (line.ar && line.ar === name.ar)));
}

/**
 * The offer to save: the form's draft, plus what the form does not edit, kept as stored (other tags and facts, photos,
 * size chart), plus the "Includes" list. That list replaces the items' names on the customer page, so a line of the
 * owner's own is saved after them.
 */
export function draftFor(editing: Editing, products: readonly CatalogProduct[], locale: Locale, pageLanguage: Locale = "en"): OfferDraft {
  const before = editing.autoBefore ? oldPrice(editing, products) : null;
  const { details: form, ...draft } = bundleDraftFrom({
    ...editing, ...(editing.autoBefore ? { priceBefore: before === null ? "" : String(before / 100) } : {}),
  }, locale);
  const stored = editing.offer?.draft.details ?? {};
  const { tags: storedTags = [], facts: storedFacts = [], includes: storedIncludes, ...kept } = stored;
  const tags = [...(form?.tags ?? []), ...storedTags.filter((tag) => !OFFER_TAGS.some((own) => own.en === tag.en))];
  const facts = [...(form?.facts ?? []), ...storedFacts.filter((fact) => fact.label.en !== READY_IN_LABEL.en)];
  const storedIds = editing.offer?.draft.productIds ?? [];
  const untouched = editing.offer !== null && String(storedIds) === String(editing.productIds)
    && JSON.stringify(editing.lines) === JSON.stringify(extraLines(storedIncludes ?? [], storedIds, products));
  let includes = storedIncludes;
  if (!untouched) {
    includes = editing.lines.length ? [...itemLines(editing.productIds, products), ...editing.lines]
      : storedIncludes?.length === 0 ? [] : undefined;
    if (includes && includes.length > INCLUDES_MAX) {
      throw new DraftError(pick(locale, `The card lists up to ${INCLUDES_MAX} lines. Remove a line or an item.`, `البطاقة تعرض حتى ${INCLUDES_MAX} سطرًا. احذف سطرًا أو صنفًا.`), "more");
    }
  }
  const details = {
    ...kept,
    ...(tags.length ? { tags } : {}),
    ...(facts.length ? { facts } : {}),
    ...(includes ? { includes } : {}),
  };
  const whole = Object.keys(details).length ? { ...draft, details } : draft;
  // A crossed-out price the owner typed is the offer's own; the worked-out one is only the item's price.
  return editing.productIds.length === 1 && (editing.autoBefore || whole.priceMinorBefore === undefined)
    ? newPrice(whole, products, locale, pageLanguage) ?? whole : whole;
}

/**
 * One item with nothing of the offer's own, saved as that product's new price (offer-kind.ts): guests then open the item
 * itself, with its choices. Null when the offer has content of its own. Such an offer holds one name and one text, so
 * they are the ones in the page's language.
 */
function newPrice(whole: OfferDraft, products: readonly CatalogProduct[], locale: Locale, pageLanguage: Locale): OfferDraft | null {
  const { title, titleAr, description, descriptionAr, ...rest } = whole;
  delete rest.priceMinorBefore;
  const words = (main: string | undefined, arabic: string | undefined) => (pageLanguage === "ar" && arabic) || main;
  const name = words(title, titleAr), text = words(description, descriptionAr);
  const plain: OfferDraft = { ...rest, ...(name ? { title: name } : {}), ...(text ? { description: text } : {}) };
  const price = products.find((product) => product.id === plain.productIds[0])?.priceMinor;
  // an item with no price of its own can only be sold at the offer's
  if (price === null || price === undefined || !isOneProductOffer(plain)) return null;
  // Guests would see nothing at all: there is no lower price to show.
  if (plain.discount.value >= price) {
    throw new DraftError(pick(locale, `Type a price lower than ${(price / 100).toFixed(2)}, what the item costs now.`, `اكتب سعرًا أقل من ${(price / 100).toFixed(2)}، وهو سعر الصنف الآن.`), "card");
  }
  return plain;
}

/** The "Ready in" minutes saved on an offer, as the owner typed them; empty when the offer has none. */
function readyMinutesOf(offer: OfferSchedule | null): string {
  const fact = offer?.draft.details?.facts?.find((entry) => entry.label.en === READY_IN_LABEL.en);
  return plainDigits(fact?.value.en?.match(/^\d+/)?.[0] ?? "");
}

/** The form of a saved offer, or of a new one. */
export function formFor(offer: OfferSchedule | null, products: readonly CatalogProduct[]): Editing {
  const productIds = offer?.draft.productIds ?? [];
  const badge = offer?.draft.badge ?? "discount";
  const before = offer?.draft.priceMinorBefore;
  return {
    offer, productIds, title: offer?.draft.title ?? "", description: offer?.draft.description ?? "",
    titleAr: offer?.draft.titleAr ?? "", descriptionAr: offer?.draft.descriptionAr ?? "",
    price: offer?.draft.discount.type === "price" ? String(offer.draft.discount.value / 100) : "",
    priceBefore: before === undefined ? "" : String(before / 100),
    // A saved offer keeps its crossed-out price as it is, or none, unless it already was the items' cost, or is one item's
    // new price, which never stores one.
    autoBefore: !offer || (before !== undefined && before === itemsSum(productIds, products)) || isOneProductOffer(offer.draft),
    autoTitle: !offer, autoBadge: !offer,
    badge, stickerText: offer?.draft.stickerText ?? defaultOfferStickerText(isOfferStickerKind(badge) ? badge : "discount"),
    stickerAssetId: offer?.draft.stickerAssetId, imageAssetId: offer?.draft.imageAssetId,
    tags: OFFER_TAGS.filter((tag) => offer?.draft.details?.tags?.some((saved) => saved.en === tag.en)).map((tag) => tag.id),
    readyMinutes: readyMinutesOf(offer),
    options: offer?.draft.options ?? [],
    lines: extraLines(offer?.draft.details?.includes ?? [], productIds, products),
    endsAt: "",
  };
}

/** The form with other items picked: an untouched name and sticker follow them. */
export function withItems(editing: Editing, productIds: string[], products: readonly CatalogProduct[]): Editing {
  const menu = productIds.map((id) => products.find((product) => product.id === id)).filter((product) => product !== undefined);
  const badge = productIds.length > 1 ? "combo" : "discount";
  return {
    ...editing, productIds,
    ...(editing.autoTitle ? comboNames(menu) : {}),
    ...(editing.autoBadge ? { badge, stickerText: defaultOfferStickerText(badge) } : {}),
  };
}

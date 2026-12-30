// Serializes the page data the prototype engine reads (catalog sections, products, offers, chips, cart settings) into the
// <script type="application/json" id="nextap-site-data"> block that public/profile-assets/site/catalog-data.js maps.
// Owns the input shape and the script-safe encoding. Excludes loading from D1/R2 (slice 3) and demo content (site-data-fixture.ts).
import type { OrderCharges } from "../../domain/order-charges";
import type { OrderDeal } from "../../domain/order-deals";
import type { OrderPlan } from "../../domain/order-rule";
import type { SitePageData } from "./site-page-data";
import type { MenuTime } from "../../domain/menu-times";
import type { CatalogOptionGroup, CatalogOptionValue, CatalogProductDetails, PublishedCatalog, PublishedOffer } from "../../domain/catalog";
import type { LiveOffers } from "../profile-view-model";
import { withReadableMinutes } from "../../domain/prep-time";
import { validMediaPreview } from "../../domain/media-preview";
import { previewFrame } from "./photo-preview-svg";

export type LocalizedText = Partial<Record<"en" | "ar", string>>;
export type OfferBadge = "hot" | "new" | "limited" | "bestseller" | "discount" | "family" | "combo" | "sticker" | null;

type SiteOptionValue = string | (Exclude<CatalogOptionValue, string> & LocalizedText);
export type SiteOptionGroup = Omit<CatalogOptionGroup, "values"> & { values: SiteOptionValue[] };

export interface SiteProductOffer {
  title?: string;
  description?: string;
  priceMinorAfter?: number;
  priceMinorBefore?: number;
  discount: { type: "percent" | "fixed"; value: number };
  badge: OfferBadge;
  stickerText?: LocalizedText;
  endsAtUtc: string;
}

export interface SiteBundleOffer {
  productIds: string[];
  title?: string;
  description?: string;
  priceMinor: number;
  priceMinorBefore?: number;
  imageAssetId?: string;
  stickerAssetId?: string;
  badge: OfferBadge;
  stickerText?: LocalizedText;
  endsAtUtc: string;
  /** Tags and facts of the bundle's item window (the product details shape). */
  details?: CatalogProductDetails;
  /** A new price on one item: the card opens this item (catalog-data.js). */
  item?: string;
  /** The bundle's own option groups (a choice of items, not of one product); empty when none. */
  options?: SiteOptionGroup[];
  /** The bundle window's photos, as SiteCatalogProduct.photos (the first is the bundle's own image). */
  photos?: string[];
}

export interface SiteCatalogProduct {
  id: string;
  productCode: string;
  title: LocalizedText;
  description?: LocalizedText;
  /** Short line on the product card. Not in the published catalog yet; the card falls back to the description. */
  summary?: string;
  details?: PublishedCatalog["products"][number]["details"];
  options: SiteOptionGroup[];
  position: number;
  imageAssetId: string | null;
  /** The item window's own wide photo (cut from the same upload as the card photo); absent for older photos. */
  imageWindowSrc?: string;
  /**
   * Every photo of the item window, in order; the first is the item's own photo (the window shows it from imageWindowSrc
   * or the card's file). Absent means that one photo: it is shown alone, with no dots. More than one gives the swipe
   * carousel and its dots. The owner's more photos of an item come from details.photos (catalog.ts ProductMorePhoto).
   */
  photos?: string[];
  categoryIds: string[];
  priceMinor: number | null;
  visible?: boolean;
  priceVisible?: boolean;
  offer?: SiteProductOffer;
  /** "Sold out today": until this moment the item shows as sold out and can't be ordered (catalog-sold-out.ts). */
  soldOutUntilUtc?: string;
  /** The menu times the item follows itself: [] is all day, absent is the same as its sections. */
  times?: string[];
}

/** The published catalog artifact shape (catalog-publication.ts), plus the optional presentation fields noted above. */
export interface SiteCatalog {
  pageId: string;
  /** imageAssetId: the category chip's own photo (its URL is in SiteData.media); absent when the owner set none. */
  categories: Array<{ id: string; title: LocalizedText; position: number; imageAssetId?: string; times?: string[] }>;
  products: SiteCatalogProduct[];
  offers?: SiteBundleOffer[];
  /** The menu's times, only on a page that has some; which are on now is menu-times.js's rule, on the clock of SiteData.menuTimeZone. */
  menuTimes?: MenuTime[];
}

export interface SiteData {
  /** Public pager target; null for previews, demos, editors, and pages that cannot page staff. */
  publicPageSlug: string | null;
  /** Page language: "ar" makes the scripts pick Arabic text and read the copy map below (default "en"). */
  language?: "en" | "ar";
  /** English prototype text to Arabic for the scripts' fixed copy (site-copy.ts); empty on English pages. */
  copy?: Readonly<Record<string, string>>;
  /** The label prices show in the page language ("EGP", or "ج.م" on an Arabic page). */
  currency: string;
  /** ISO code of the business currency the label stands for; absent in the demo fixtures (EGP). */
  currencyCode?: string;
  /** Words of the messages visitors send (site-messages.ts): the owner's wording or the page language's default. Absent: the scripts' English words. */
  messages?: Readonly<Record<string, string>>;
  catalog: SiteCatalog;
  /** The café's time zone, on a page with menu times. */
  menuTimeZone?: string;
  /** Live schedule offers (the same shape the public page embeds as live-offers); null when none apply. */
  liveOffers: { products: Record<string, SiteProductOffer>; offers: SiteBundleOffer[] } | null;
  /** Asset id to photo URL for the demo. Real pages leave it empty and use the published /media/<id>.avif route. */
  media: Record<string, string>;
  /**
   * Blurred preview of a photo while it downloads: media id (the same id as SiteCatalogProduct.imageAssetId) to a tiny WebP
   * data URI the owner's browser made at upload (domain/media-preview.ts). One entry per media id, however many cards use
   * it; ids without a preview (older photos) are absent, and the field is absent when no photo has one. Carries only
   * catalog card photos (the catalog's own cards, Top picks); gallery and service photos carry theirs in the markup.
   * catalog.js paints it as the card photo's background (previewFrame around it; the .pv rule in site.css stretches it to the
   * photo box) on Top picks, offer and catalog cards, and never fails without it.
   */
  previews?: Record<string, string>;
  /** photo-preview-svg.ts previewFrame(): the soft look's CSS value split around a preview; present exactly when previews is. */
  previewFrame?: [string, string];
  presentation: {
    /** Recommendation heading per category id; absent means "Recommended in {category}". */
    sectionHeadings?: Record<string, LocalizedText>;
    /** Chip bar; absent means All plus one chip per category. */
    chips?: Array<{ label: string; imageAssetId: string | null; category: string | null }>;
  };
  settings: SiteCartSettings;
  /** Present when loyalty stamps are on: on-site checkout offers the optional WhatsApp number; line is the text under it (null: none). */
  loyalty?: { line: LocalizedText | null; group?: true };
  /** 1 on tier 2 and up (waiterScan) when the page takes on-site orders: a table order shows the guest an order code, which the waiter scan page reads, also with no pager. */
  waiter?: 1;
  /** Business values for the Vodafone and Wi-Fi windows and the empty cart (site-page-data.ts); absent in the demo fixture. */
  page?: SitePageData;
  /** Menu version of a published page (site-version.ts): the token its `/v` file holds, so menu-refresh.js can tell the menu changed. Absent on previews and demos. */
  v?: string;
}

/** Profile-view order type ids (dine_in is the on-site type; its charge key is onsite, see domain/order-charges.ts). */
export type SiteOrderModeId = "dine_in" | "delivery" | "pickup";

/** Cart and receipt settings (site-cart-settings.ts maps them from the view model). */
export interface SiteCartSettings {
  /** Enabled order types in cart order; labels are localized, icons are picked by id in cart-order.js. */
  orderModes: Array<{ id: SiteOrderModeId; label: LocalizedText }>;
  /** 1 for a booking type (salon, clinic): the cart's pickup is a booking request with an optional preferred time (cart.js). */
  booking?: 1;
  /** Charges by order type, plus `deals`: the owner's switched-on checkout offers (cart-order.js applies them), and `tz`: the café's time zone they run in. */
  charges: (OrderCharges & { deals?: OrderDeal[]; best?: 1; tz?: string }) | null;
  /** WhatsApp destination for the order message (wa.me or api.whatsapp.com https URL); empty when the page has none. */
  whatsapp: string;
  /** Shop name and area printed on the receipt. */
  business: { name: string; area: string };
  /** When each order type can be sent (domain/order-rule.ts); absent on previews, demos and pages published before it. */
  times?: OrderPlan;
  /** Delivery and pickup (domain/order-later.ts): `wa` 1 when WhatsApp confirms them in place of the cashier app, `days` how many days
   * ahead a guest can book (0: off) when it is not the usual 7. */
  remote?: { wa?: 1; days?: number };
}

export function renderSiteDataScript(data: SiteData): string {
  return `<script type="application/json" id="nextap-site-data">${JSON.stringify(data).replace(/</g, "\\u003c")}</script>`;
}

/** Maps the publication catalog and its live schedule effects to the prototype data contract. */
export function siteCatalogData(catalog: PublishedCatalog | null | undefined, liveOffers: LiveOffers | undefined, mediaBasePath = "/media", language: "en" | "ar" = "en"): Pick<SiteData, "catalog" | "liveOffers" | "media" | "presentation" | "previews" | "previewFrame"> {
  const source: PublishedCatalog = catalog ?? { pageId: "", revision: 0, categories: [], products: [] };
  return {
    catalog: {
      pageId: source.pageId,
      categories: source.categories.map(({ id, title, position, imageAssetId, times }) => ({ id, title, position, ...(imageAssetId ? { imageAssetId } : {}), ...(times?.length ? { times } : {}) })),
      products: source.products.map((product) => ({
        id: product.id, productCode: product.productCode, title: product.title,
        ...(product.description ? { description: product.description } : {}),
        ...siteDetailsAndPhotos(product, mediaBasePath),
        options: optionGroups(product.options), position: product.position, imageAssetId: product.imageAssetId,
        ...(product.imageAssetId && product.imageWindowAssetId ? {
          imageWindowSrc: `${mediaBasePath}/${encodeURIComponent(product.imageWindowAssetId)}.${product.imageWindowContentType === "image/webp" ? "webp" : "avif"}`,
        } : {}),
        categoryIds: product.categoryIds, priceMinor: product.priceMinor ?? null,
        ...(product.visible !== undefined ? { visible: product.visible } : {}),
        priceVisible: product.priceMinor !== undefined,
        ...(product.offer ? { offer: product.offer } : {}),
        ...(product.soldOutUntilUtc ? { soldOutUntilUtc: product.soldOutUntilUtc } : {}),
        ...(product.times ? { times: product.times } : {}),
      })),
      ...(source.offers ? { offers: source.offers.map((offer) => siteBundleOffer(offer, language)) } : {}),
      ...(source.menuTimes ? { menuTimes: source.menuTimes } : {}),
    },
    liveOffers: liveOffers ? { products: liveOffers.products, offers: liveOffers.offers.map((offer) => siteBundleOffer(offer, language)) } : null,
    media: { ...choicePhotoMedia(source.products, mediaBasePath), ...categoryPhotoMedia(source.categories, mediaBasePath), ...offerPhotoMedia([...(source.offers ?? []), ...(liveOffers?.offers ?? [])], mediaBasePath) },
    ...catalogPreviews(source.products),
    presentation: {},
  };
}

const photoSrc = (base: string, id: string, type: string | undefined) => `${base}/${encodeURIComponent(id)}.${type === "image/webp" ? "webp" : "avif"}`;
/** The product's details without its more photos, and the item window's photo list when it has more photos: its own photo first (the window file, else the card), then the more photos. */
function siteDetailsAndPhotos(product: PublishedCatalog["products"][number], mediaBasePath: string): { details?: SiteCatalogProduct["details"]; photos?: string[] } {
  const details = product.details;
  if (!details) return {};
  const { photos: more, ...rest } = details;
  const kept = Object.keys(rest).length ? { details: withReadableMinutes(rest) } : {};
  if (!more?.length || !product.imageAssetId) return kept;
  const own = product.imageWindowAssetId ? photoSrc(mediaBasePath, product.imageWindowAssetId, product.imageWindowContentType) : photoSrc(mediaBasePath, product.imageAssetId, product.imageContentType);
  return { ...kept, photos: [own, ...more.map((photo) => photoSrc(mediaBasePath, photo.imageAssetId, photo.imageContentType))] };
}

/** SiteData.previews of the products' card photos, once per media id; nothing when no product photo has a preview. */
function catalogPreviews(products: PublishedCatalog["products"]): Pick<SiteData, "previews" | "previewFrame"> {
  const previews: Record<string, string> = {};
  for (const product of products) {
    // checked again here: the script writes it into a CSS url() without escaping it
    const preview = validMediaPreview(product.imagePreview);
    if (product.imageAssetId && preview) previews[product.imageAssetId] = preview;
  }
  return Object.keys(previews).length ? { previews, previewFrame: previewFrame() } : {};
}

/** A choice's own photo by public id, with its file type (a WebP photo would not load from the page's default .avif address). */
function choicePhotoMedia(products: PublishedCatalog["products"], mediaBasePath: string): Record<string, string> {
  const media: Record<string, string> = {};
  for (const group of products.flatMap((product) => product.options as Array<{ values?: unknown }>)) {
    for (const value of Array.isArray(group?.values) ? group.values : []) {
      const photo = value as { imageAssetId?: unknown; imageContentType?: unknown };
      if (typeof photo?.imageAssetId === "string" && photo.imageAssetId) {
        media[photo.imageAssetId] = `${mediaBasePath}/${encodeURIComponent(photo.imageAssetId)}.${photo.imageContentType === "image/webp" ? "webp" : "avif"}`;
      }
    }
  }
  return media;
}

/** A category chip's own photo by public id, with its file type (publication-media transformCatalogMedia). */
function categoryPhotoMedia(categories: PublishedCatalog["categories"], mediaBasePath: string): Record<string, string> {
  const media: Record<string, string> = {};
  for (const { imageAssetId: id, imageContentType: type } of categories) {
    if (id && type) media[id] = `${mediaBasePath}/${encodeURIComponent(id)}.${type === "image/webp" ? "webp" : "avif"}`;
  }
  return media;
}

/** A live bundle offer's own photo and sticker by public id, with its file type (publication-media transformOfferMedia). */
function offerPhotoMedia(offers: ReadonlyArray<Pick<PublishedOffer, "imageAssetId" | "imageContentType" | "stickerAssetId" | "stickerContentType">>, mediaBasePath: string): Record<string, string> {
  const media: Record<string, string> = {};
  for (const offer of offers) {
    for (const [id, type] of [[offer.imageAssetId, offer.imageContentType], [offer.stickerAssetId, offer.stickerContentType]] as const) {
      if (id && type) media[id] = `${mediaBasePath}/${encodeURIComponent(id)}.${type === "image/webp" ? "webp" : "avif"}`;
    }
  }
  return media;
}

/**
 * A bundle offer as the page reads it: its saved option groups become site option groups, and an Arabic page shows the
 * owner's Arabic title and description where there are some (the page's own text otherwise). The page's scripts only ever
 * see the one text, so the guest page carries nothing extra.
 */
function siteBundleOffer(offer: Omit<SiteBundleOffer, "options"> & Pick<PublishedOffer, "titleAr" | "descriptionAr"> & { options?: PublishedOffer["options"] }, language: "en" | "ar"): SiteBundleOffer {
  const { options, titleAr, descriptionAr, title, description, details, ...rest } = offer;
  const shownTitle = language === "ar" ? titleAr?.trim() || title : title;
  const shownDescription = language === "ar" ? descriptionAr?.trim() || description : description;
  return { ...rest, ...(details ? { details: withReadableMinutes(details) } : {}), ...(shownTitle ? { title: shownTitle } : {}), ...(shownDescription ? { description: shownDescription } : {}), ...(options ? { options: optionGroups(options) } : {}) };
}

/** The catalog's option groups as the guest page reads them (also the server's order pricing, domain/order-pricing.ts). */
export function optionGroups(options: unknown): SiteOptionGroup[] {
  if (!Array.isArray(options)) return [];
  return options.flatMap((item, index) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) return [];
    const group = item as Partial<CatalogOptionGroup> & { name?: unknown; options?: unknown[] };
    const normalized = Array.isArray(group.values) ? group.values : (Array.isArray(group.options) ? group.options : []).flatMap((value): CatalogOptionValue[] => {
      if (typeof value === "string") return [value];
      if (value && typeof value === "object" && !Array.isArray(value)) {
        const option = value as { value?: unknown; label?: unknown };
        if (typeof option.value === "string") return [typeof option.label === "object" && option.label ? option.label as LocalizedText : option.value];
      }
      return [];
    });
    return normalized.length ? [{
      id: String(group.id ?? index),
      title: typeof group.title === "object" && group.title !== null
        ? group.title as LocalizedText
        : { en: String(group.name ?? group.title ?? "Options") },
      values: normalized,
      ...(group.defaultValue !== undefined ? { defaultValue: group.defaultValue } : {}),
      ...(group.selection !== undefined ? { selection: group.selection } : {}),
      ...(group.max !== undefined ? { max: group.max } : {}),
      ...(group.required !== undefined ? { required: group.required } : {}),
    }] : [];
  });
}

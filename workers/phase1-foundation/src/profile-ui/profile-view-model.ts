// Shared public profile data contracts and HTML boundary helpers. Page rendering lives in site/.
import type { OrderCharges } from "../domain/order-charges";
import type { OrderDeal } from "../domain/order-deals";
import type { PageLoyalty } from "../domain/loyalty-page-line";
import type { CatalogProductDetails } from "../domain/catalog";
import type { PageCurrency, VisitorMessages } from "../domain/profile-visitor-settings";
import type { ContactEntry } from "../domain/profile-contacts";
import type { ProfileLabels } from "../domain/profile-labels";
import type { ProfileCta } from "../domain/profile-cta";
import type { OrderRemote } from "../domain/order-later";
import type { OrderTimes } from "../domain/order-times";
import type { OrderPlan } from "../domain/order-rule";

export type ProfileLanguage = "en" | "ar";
export type ProfilePaletteId = string;
export type ProfilePresentation = { preset: { id:string; vocabulary:{catalog:Record<ProfileLanguage,string>;item:Record<ProfileLanguage,string>;cart:Record<ProfileLanguage,string>}; sections:{profile:boolean;catalog:boolean;cart:boolean}; components?:Partial<Record<"profile"|"catalog"|"cart",string[]>>; fulfilmentModes:Array<"dine_in"|"pickup"|"delivery"> }; palette:{primary:string;secondary:string}; /** A non-classic guest page template id (domain/site-templates.ts); absent on the classic page. */ siteTemplate?:string };
export interface ProfileImage {
  src: string;
  alt: string;
  mediaAssetId?: string;
  mediaContentType?: "image/avif" | "image/webp";
  /** Blurred preview data URI the owner's browser made at upload (domain/media-preview.ts); shown under gallery and service photos while they load. */
  preview?: string;
  /** The logo's larger file for the tap-to-enlarge view: srcLarge for a bundled asset, or the private companion media file. */
  srcLarge?: string;
  mediaLargeAssetId?: string;
  mediaLargeContentType?: "image/avif" | "image/webp";
  /** Published cover or logo only: its JPEG share copy (/media/<id>.jpg, size in SHARE_IMAGE_PIXELS) for the link preview. */
  mediaShareAssetId?: string;
}

/** A gallery photo; its extra photos (at most 14) show under it in the photo window (domain/profile-gallery.ts). */
export interface ProfileGalleryImage extends ProfileImage {
  extras?: ProfileImage[];
}

export interface ProfileLink {
  label: string;
  href: string;
  icon?: string;
  // Optional account name shown on the tile (for example "@northside"); max 60 characters. Older drafts without it show the label.
  handle?: string;
}

export interface ProfileNavigation {
  homeHref: string;
  catalogHref: string;
  cartHref: string;
}

export interface ProfileService {
  id: string;
  title: string;
  description: string;
  image: ProfileImage;
  detail?: string;
  /** The owner's own text for this card's Book now button; unset uses the page's (labels.bookNow, else "Book now"). */
  actionLabel?: string;
  /** Where this card's Book now sends the guest; unset parts follow the page default (`bookNow`, domain/profile-cta.ts). */
  cta?: ProfileCta;
  /** Site page: the price shown on the card back as "From <price>", e.g. "60.00 EGP". */
  price?: string;
  /** Site page: up to three short lines on the card back. */
  points?: string[];
}

export interface ProfileOffer {
  badge: "hot" | "new" | "limited" | "bestseller" | "discount" | "family" | "combo" | "sticker" | null;
  discount: { type: "percent" | "fixed"; value: number };
  /** Already formatted, e.g. "60.00 EGP". */
  priceBefore?: string;
  priceAfter?: string;
  endsAtUtc: string;
}

export interface ProfileBranch {
  name: string;
  address: string;
  hours?: string;
  directionsHref: string;
  /** Where a tap on the card goes: the map link (the default) or another https link the owner set. */
  tapTo?: "maps" | "link";
  linkHref?: string;
  image?: ProfileImage;
}

/** The address a branch card opens, or "" when the owner set none. */
export function branchHref(branch: ProfileBranch): string {
  return (branch.tapTo === "link" ? branch.linkHref : branch.directionsHref)?.trim() ?? "";
}

export interface WifiVisitorViewModel {
  slug: string;
  /** Stable form id is present only when visitor lead collection is enabled. */
  formId?: string;
  skipEnabled: boolean;
  ssid: string;
  password?: string;
  fields: Array<{ name: string; type: "text" | "email" | "phone" | "number"; required: boolean; label: string }>;
  formEnabled?: boolean;
  /** Generated QR SVG from the draft; publication moves it to its own file and leaves qrSvgPath. */
  qrSvg?: string;
  /** Absolute path of the published QR SVG; absent when the page draws the QR itself. */
  qrSvgPath?: string;
}

/** Live offers of the published page, embedded so the public catalog shows them; the catalog artifact itself has no schedules. */
export interface LiveOffers {
  products: Record<string, ProfileOffer>;
  offers: Array<{ productIds: string[]; title?: string; description?: string; titleAr?: string; descriptionAr?: string; priceMinor: number; priceMinorBefore?: number; imageAssetId?: string; imageContentType?: "image/avif" | "image/webp"; stickerContentType?: "image/avif" | "image/webp"; stickerAssetId?: string; badge: "hot" | "new" | "limited" | "bestseller" | "discount" | "family" | "combo" | "sticker" | null; stickerText?: { en: string; ar: string }; endsAtUtc: string; details?: CatalogProductDetails; options?: unknown[] }>;
}

export interface BusinessProfileViewModel {
  editorSampleSections?: string[];
  liveOffers?: LiveOffers;
  editorCatalogReference?: string;
  /** Owner-selected charges by order type; omitted charge values are disabled. */
  sectionOrder?: string[];
  hiddenSections?: string[];
  orderCharges?: OrderCharges;
  /** Owner-made checkout offers (free delivery, buy X get Y); the cart applies the live ones (domain/order-deals.ts). */
  orderDeals?: OrderDeal[];
  /** True: only the biggest whole-order discount applies; absent: they add up (domain/order-deals.ts validateOrderDealsBestOnly). */
  orderDealsBestOnly?: boolean;
  /** Stable published page identifier used only for tap summaries. */
  analyticsPageId?: string;
  /** The page's IANA time zone (business_pages.timezone); checkout offers run on this clock. Set at publish. */
  pageTimeZone?: string;
  /** Action keys marked for the tap counter: every button on the page of a business with Pro (analytics pack), none otherwise. */
  analyticsActions?: string[];
  /** True on the page of a business with Pro (analytics pack): the tap counter loads and counts buttons and menu items. */
  analyticsEnabled?: boolean;
  /** Tier 2 and up (plan feature waiterScan): a table order gives the guest an order code for the waiter scan page (`/b/<slug>/waiter`). */
  waiterScan?: boolean;
  /** Set when the business has loyalty stamps on: the checkout shows the optional WhatsApp number and this line under it. Absent when off. */
  loyalty?: PageLoyalty | null;
  paletteId?: ProfilePaletteId;
  presentation?: ProfilePresentation;
  language: ProfileLanguage;
  direction: "ltr" | "rtl";
  brandName: string;
  businessName: string;
  logo: ProfileImage;
  cover: ProfileImage;
  location: string;
  openStatus: string;
  rating: string;
  contact: { phone: string; whatsapp?: string; vcard?: string };
  actions: { directions: string; reviews?: string; catalogHref?: string };
  catalogEnabled?: boolean;
  /** Search placeholder and label on the catalog tab; omitted, the vocabulary's "Search <catalog>" is used. */
  catalogSearchLabel?: string;
  update?: { label: string; age: string; message: string; i18n?: Partial<Record<"en" | "ar", Record<string, string>>> };
  services: ProfileService[];
  testimonials: Array<{ quote: string; author: string; rating?: string; /** Second line under the author, e.g. "Regular since 2022"; max 60 characters. */ note?: string }>;
  /** Heading is optional: when empty the page shows "About <business name>". */
  about: { heading?: string; body: string };
  gallery: ProfileGalleryImage[];
  socialLinks: ProfileLink[];
  openingHours: Array<{ day: string; hours: string }>;
  // Structured weekly intervals in the page timezone, set by the owner's hours editor or the weekly-hours schedule; the
  // browser works out the "Open now · until 5:00 PM" line from them (site/opening-schedule.ts, open-status.js). An end
  // minute at or before the start closes after midnight.
  openingWeek?: { timezone: string; intervals: Array<{ weekday: number; startMinute: number; endMinute: number; allDay: boolean }> };
  /** Special dates that replace the week's hours (holidays, a late night), YYYY-MM-DD in the page timezone, inclusive; no hours means closed all day. */
  openingExceptions?: Array<{ from: string; to: string; hours: Array<{ startMinute: number; endMinute: number }> }>;
  /** Set while a published open or closed schedule (availability override) is live: the page shows it as written instead of working it out. */
  openOverride?: "open" | "closed";
  /** Set with openOverride by a live schedule: its end (ISO, UTC), or null when the stored schedule has none. */
  openOverrideEndsAtUtc?: string | null;
  /** The owner's choice of when each order type can be sent (domain/order-times.ts); an absent type follows the hours. */
  orderTimes?: OrderTimes;
  /** The owner's delivery and pickup settings (domain/order-later.ts); absent: its default. */
  orderRemote?: OrderRemote;
  /** The ordering times compiled at publish from orderTimes, the hours and special dates; `at` is the publish time. */
  orderPlan?: OrderPlan & { at: number };
  branches: ProfileBranch[];
  faqs: Array<{ question: string; answer: string }>;
  payments: ProfileImage[];
  vodafoneCash?: { number: string };
  /** Every number and link, with where each shows (domain/profile-contacts.ts); absent reads the fields above. */
  contactEntries?: ContactEntry[];
  /** What else "Add to contacts" saves (site/site-saved-contact.ts). */
  savedContact?: { hours?: boolean; description?: boolean; note?: string };
  /** The time zone the owner picked. The owner's publish moves the page's clock (business_pages.timezone) and the hours to it. */
  cafeTimeZone?: string;
  /** The owner's own line at the bottom of the page. */
  footerText?: string;
  /** ISO code of the business currency (domain/profile-visitor-settings.ts lists the choices); absent means EGP. */
  currency?: PageCurrency;
  /** The owner's own wording of the messages visitors send (Book now, the WhatsApp order); unset parts use the defaults. */
  visitorMessages?: VisitorMessages;
  /** Where Book now sends the guest by default (WhatsApp, call, SMS, email or a link); its message is visitorMessages.bookNow. */
  bookNow?: ProfileCta;
  /** The owner's own text for the page's fixed titles and buttons (domain/profile-labels.ts); unset ones use the built-in text. */
  labels?: ProfileLabels;
  /** Set by whoever renders the public page: its own absolute address, for the {link} placeholder of a Book now message. */
  pageUrl?: string;
  paymentDetailsNote?: string;
  footerLogo: ProfileImage;
  navigation?: ProfileNavigation;
  /** Figma's expanded profile frame opens this service detail over the page. */
  mediaBasePath?: string;
  /** Owner preview only: catalog photo asset id to its draft preview URL (published pages use /media/<id>.avif). */
  catalogMedia?: Record<string, string>;
  /** Published Wi-Fi details and form only; omission means the feature is unavailable. */
  wifi?: WifiVisitorViewModel;
  quickActionsPerRow?: number;
  /** The owner's language-switch setting as saved in the draft (domain/profile-translations.ts languageSwitchOn). */
  languageSwitch?: boolean;
  /** The language guests see (first, with the switch on), when the owner chose the other one from `language`. */
  guestLanguage?: "en" | "ar";
  /** Set by whoever renders a page with the switch on: the address of the same page in the other language (site-language-switch.ts). */
  languageSwitchHref?: string;
}

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => {
    const entities: Record<string, string> = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };
    return entities[character] ?? character;
  });
}

export function safeHref(href: string): string {
  const allowedScheme = /^(https?:\/\/|tel:|sms:|mailto:|#|\/(?![\\/]))/i.test(href);
  const hasControlCharacter = Array.from(href).some((character) => {
    const codePoint = character.charCodeAt(0);
    return codePoint < 32 || codePoint === 127;
  });
  if (allowedScheme && !href.includes("\\") && !hasControlCharacter) return escapeHtml(href);
  return "#";
}


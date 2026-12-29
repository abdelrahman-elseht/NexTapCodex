// Owns the owner app's local mirror of the profile-view section content and the editor section ids.
// Excludes Worker rendering, validation rules (those live in profile-section-editor.tsx), and API transport.
// Mirrors workers/phase1-foundation/src/profile-ui/profile-view-model.ts BusinessProfileViewModel; keep field names in sync.
import type { ContactEntry } from "@/workers/phase1-foundation/src/domain/profile-contacts";
import type { OrderDeal } from "@/workers/phase1-foundation/src/domain/order-deals";
import type { ProfileCta } from "@/workers/phase1-foundation/src/domain/profile-cta";
import type { ProfileLabels } from "@/workers/phase1-foundation/src/domain/profile-labels";
import type { OrderRemote } from "@/workers/phase1-foundation/src/domain/order-later";
import type { OrderTimes } from "@/workers/phase1-foundation/src/domain/order-times";

export type ProfileImage = {
  src: string;
  alt: string;
  mediaAssetId?: string | undefined;
  mediaContentType?: "image/avif" | "image/webp" | undefined;
};

/** A gallery photo and its extra photos (at most 14), shown under it in the customer's photo window. */
export type GalleryImage = ProfileImage & { extras?: ProfileImage[] | undefined };

export type ProfileLink = { label: string; href: string; icon?: string | undefined; handle?: string | undefined };

export type ProfileService = {
  id: string;
  title: string;
  description: string;
  image: ProfileImage;
  /** Back of the card title (Worker: shown instead of description when set). */
  detail?: string;
  /** The card's own Book now text (max 18); unset: the page's Book now label. */
  actionLabel?: string | undefined;
  /** Where this card's Book now sends the guest; unset parts follow the page's `bookNow` (editors/cta.ts). */
  cta?: ProfileCta | undefined;
  /** Site page: the price shown on the card back as "From <price>", e.g. "60.00 EGP". */
  price?: string;
  /** Site page: up to three short lines on the card back. */
  points?: string[];
};

export type ProfileBranch = {
  name: string;
  address: string;
  hours?: string;
  directionsHref: string;
  /** Where a tap on the branch card goes: the map link (the default) or linkHref. */
  tapTo?: "maps" | "link";
  linkHref?: string;
  image?: ProfileImage;
};

export type ProfileReview = { quote: string; author: string; rating?: string; /** Second line under the author, max 60 characters. */ note?: string };
export type ProfileFaq = { question: string; answer: string };
export type ProfileHours = { day: string; hours: string };
export type OpeningWeek = { timezone: string; intervals: Array<{ weekday: number; startMinute: number; endMinute: number; allDay: boolean }> };
export type OpeningException = { from: string; to: string; hours: Array<{ startMinute: number; endMinute: number }> };

/** The profile-view section content. Unknown fields are preserved because edits spread the whole object. */
export type ProfileModel = {
  language: "en" | "ar";
  direction: "ltr" | "rtl";
  brandName: string;
  businessName: string;
  logo: ProfileImage;
  cover: ProfileImage;
  location: string;
  openStatus: string;
  rating: string;
  contact: { phone: string; whatsapp?: string | undefined; vcard?: string | undefined };
  actions: { directions: string; reviews?: string; catalogHref?: string };
  update?: { label: string; age: string; message: string } | undefined;
  services: ProfileService[];
  testimonials: ProfileReview[];
  /** Heading is optional: when empty the page shows "About <business name>". */
  about: { heading?: string; body: string };
  gallery: GalleryImage[];
  socialLinks: ProfileLink[];
  openingHours: ProfileHours[];
  /** The week the page works "Open now" out from (editors/hours-model.ts writes it with openingHours); weekday 0 is Sunday. */
  openingWeek?: OpeningWeek | undefined;
  /** The time zone the owner picked (editors/hours-days.ts pickTimezone); their publish moves the page's clock to it. */
  cafeTimeZone?: string | undefined;
  /** Special dates that replace a day's hours, YYYY-MM-DD inclusive; no hours means closed all day. */
  openingExceptions?: OpeningException[] | undefined;
  branches: ProfileBranch[];
  faqs: ProfileFaq[];
  payments: ProfileImage[];
  vodafoneCash?: { number: string } | undefined;
  paymentDetailsNote?: string | undefined;
  footerLogo: ProfileImage;
  /** Every number and link with where each shows (contact/; Worker: domain/profile-contacts.ts). */
  contactEntries?: ContactEntry[] | undefined;
  /** What else "Add to contacts" saves (contact/saved-contact-screen.tsx). */
  savedContact?: { hours?: boolean; description?: boolean; note?: string; i18n?: Partial<Record<"en" | "ar", { note?: string }>> } | undefined;
  /** The owner's own line at the bottom of the page. */
  footerText?: string | undefined;
  sectionOrder?: string[];
  hiddenSections?: string[];
  /** Page currency code (EGP, SAR, ...); editors/currency.ts reads it, EGP when unset. */
  currency?: string | undefined;
  /** Owner-made checkout offers (checkout-offers/); mirror of the Worker's OrderDeal list. */
  orderDeals?: OrderDeal[] | undefined;
  /** True when the owner unticked "whole-order discounts add up": only the biggest one applies. */
  orderDealsBestOnly?: boolean | undefined;
  /** The order types on the page and when each takes orders: written by the order types window (PUT /order-modes). */
  orderModes?: Array<"onsite" | "pickup" | "delivery"> | undefined;
  orderTimes?: OrderTimes | undefined;
  orderRemote?: OrderRemote | undefined;
  /** Shows the Arabic/English button on the page (off when unset). The other language's text sits beside each field as
   * `i18n: { en?: {...}, ar?: {...} }` (translations/translation-fields.ts; Worker: domain/profile-translations.ts). */
  languageSwitch?: boolean | undefined;
  /** The language guests see (first, with the button on), when the owner chose the one the page is not written in.
   * Unset: the page's own language (Worker: domain/profile-translations.ts guestLanguageOf). */
  guestLanguage?: "en" | "ar" | undefined;
  /** The owner's own titles and button words (editors/page-labels.ts); unset ones use the page's built-in text. */
  labels?: (ProfileLabels & { i18n?: Partial<Record<"en" | "ar", ProfileLabels>> }) | undefined;
  /** Where every service's Book now sends the guest by default; its message is `visitorMessages.bookNow`. */
  bookNow?: ProfileCta | undefined;
  [extra: string]: unknown;
};

export const MOVABLE_SECTION_IDS = [
  "add-contact", "update", "contact-actions", "services", "top-picks", "reviews", "about",
  "gallery", "social-links", "opening-hours", "branches", "faq", "payment-options", "wifi",
] as const;

/** Sections whose cards are list items addressed by index in the model array. */
export const LIST_SECTION_IDS = [
  "services", "reviews", "gallery", "social-links", "branches", "faq",
] as const;

export function isMovableSection(id: string): boolean {
  return (MOVABLE_SECTION_IDS as readonly string[]).includes(id);
}

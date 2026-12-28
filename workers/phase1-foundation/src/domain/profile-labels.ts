// Owns the owner's own text for the guest page's fixed titles and buttons (profile-view field `labels`): which ones can be
// renamed, their character limits, their validation, and turning them into the page's copy lookup (site-copy.ts keys).
// `labels` holds text in the page's own language; `labels.i18n.<other>` holds the other language's (profile-translations.ts).
// An unset or blank label uses that language's built-in text. Safety, privacy and order status lines are left out on
// purpose: they always read as NexTap wrote them. Excludes rendering (profile-ui/site) and the owner editor (apps/owner).
import { DomainError } from "./errors";

export type LabelGroup = "titles" | "home" | "menu" | "cart";
/** `key` is the English text the page and its scripts look up (site-copy.ts); `max` is the owner's character limit. */
export interface LabelDefinition { key: string; group: LabelGroup; max: number }

export const PAGE_LABELS = {
  servicesTitle: { key: "Services", group: "titles", max: 28 },
  topPicksTitle: { key: "Top picks", group: "titles", max: 28 },
  reviewsTitle: { key: "Reviews", group: "titles", max: 28 },
  galleryTitle: { key: "Gallery", group: "titles", max: 28 },
  socialTitle: { key: "Social links", group: "titles", max: 28 },
  hoursTitle: { key: "Opening hours", group: "titles", max: 28 },
  locationsTitle: { key: "Locations", group: "titles", max: 28 },
  faqTitle: { key: "FAQs", group: "titles", max: 28 },
  paymentsTitle: { key: "Payment options", group: "titles", max: 28 },
  // The big word across the footer. Its built-in text comes from the business name (defaultFooterWord), not the page copy.
  footerWord: { key: "Footer word", group: "titles", max: 12 },
  addContact: { key: "Add to contacts", group: "home", max: 22 },
  bookNow: { key: "Book now", group: "home", max: 18 },
  call: { key: "CALL", group: "home", max: 10 },
  whatsapp: { key: "WHATSAPP", group: "home", max: 10 },
  directions: { key: "DIRECTIONS", group: "home", max: 10 },
  reviews: { key: "REVIEWS", group: "home", max: 10 },
  wifi: { key: "WI-FI", group: "home", max: 10 },
  menuTitle: { key: "Find your next favorite.", group: "menu", max: 32 },
  offersTitle: { key: "Offers worth a pause", group: "menu", max: 28 },
  categoriesTitle: { key: "Browse categories", group: "menu", max: 28 },
  getOffer: { key: "GET OFFER", group: "menu", max: 14 },
  addToCart: { key: "Add to cart", group: "menu", max: 18 },
  seeMore: { key: "SEE MORE", group: "menu", max: 14 },
  seeLess: { key: "SEE LESS", group: "menu", max: 14 },
  browseMenu: { key: "Browse the menu", group: "cart", max: 22 },
  confirm: { key: "Send order", group: "cart", max: 22 },
  confirmWhatsapp: { key: "Send on WhatsApp", group: "cart", max: 22 },
  orderTogether: { key: "Share cart with friends", group: "cart", max: 24 },
  getWifi: { key: "Get Wi-Fi", group: "cart", max: 18 },
} as const satisfies Record<string, LabelDefinition>;

export type LabelId = keyof typeof PAGE_LABELS;
export type ProfileLabels = Partial<Record<LabelId, string>>;
export const LABEL_IDS = Object.keys(PAGE_LABELS) as LabelId[];

const isRecord = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === "object" && !Array.isArray(value);
const isLabelId = (value: string): value is LabelId => Object.prototype.hasOwnProperty.call(PAGE_LABELS, value);
/**
 * True when `text` is plain words: none of < > " ` or backslash (which the page's scripts would read as markup or which
 * would end an attribute), and no control characters.
 */
export function isPlainLabel(text: string): boolean {
  if (/[<>"`\\]/.test(text)) return false;
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    if (code < 32 || code === 127) return false;
  }
  return true;
}

/**
 * Every text in `labels` and its `i18n` blocks names a known label, fits its limit and is plain words (no < > " ` or
 * backslash). 422 `invalid_profile_labels`.
 */
export function validateProfileLabels(content: unknown): void {
  if (!isRecord(content) || content.labels === undefined) return;
  const fail = (): never => { throw new DomainError("invalid_profile_labels", 422); };
  const check = (texts: unknown) => {
    if (!isRecord(texts)) fail();
    for (const [id, text] of Object.entries(texts as Record<string, unknown>)) {
      if (!isLabelId(id) || typeof text !== "string" || text.length > PAGE_LABELS[id].max || !isPlainLabel(text)) fail();
    }
  };
  const { i18n, ...own } = isRecord(content.labels) ? content.labels : fail();
  check(own);
  if (i18n === undefined) return;
  if (!isRecord(i18n)) fail();
  for (const [language, texts] of Object.entries(i18n as Record<string, unknown>)) {
    if (language !== "en" && language !== "ar") fail();
    check(texts);
  }
}

/**
 * The page's renamed texts as copy overrides (English prototype key to the owner's text); blank labels are left out.
 * `groups` keeps only those groups (the menu and cart ones are all the page's scripts need).
 */
export function labelCopy(labels: unknown, groups?: readonly LabelGroup[]): Record<string, string> {
  if (!isRecord(labels)) return {};
  const out: Record<string, string> = {};
  for (const [id, text] of Object.entries(labels)) {
    if (!isLabelId(id) || typeof text !== "string" || !text.trim()) continue;
    if (!groups || groups.includes(PAGE_LABELS[id].group)) out[PAGE_LABELS[id].key] = text.trim();
  }
  return out;
}

/**
 * The footer's big word when the owner sets none (footerWord): the business name's first Latin word in capitals
 * (NORTHSIDE for "Northside Coffee"), on Arabic pages too, skipping a title or initials ("Dr.", "Mr", "&") so
 * "Dr. Mona Hassan" gives MONA, not D R . A name with no Latin letters uses the Arabic rule: Arabic names put the
 * category first ("مقهى نورثسايد"), so the last word is the word.
 */
export function defaultFooterWord(name: string, language: string): string {
  const names = name.trim().split(/\s+/).filter(Boolean);
  const latin = names.filter((word) => /[A-Za-z]/.test(word));
  const word = latin.find((w) => !w.includes(".") && w.replace(/[^A-Za-z]/g, "").length >= 3) ?? latin[0];
  return (word ?? (language === "ar" ? names[names.length - 1] : names[0]) ?? "").toUpperCase();
}

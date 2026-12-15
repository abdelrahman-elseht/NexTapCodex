// Owns the business currency and the owner's own wording of the messages the public page sends (profile-view fields
// `currency` and `visitorMessages`): the allowed values and their validation. Both are optional, so drafts saved before
// they existed stay valid. Excludes the default wording (profile-ui/site/site-messages.ts) and how prices are shown.
import { DomainError } from "./errors";

/**
 * Currencies a business can choose, with the label its prices show per page language. Prices are stored in hundredths
 * (priceMinor / 100), so only currencies with two decimals are offered (not KWD, BHD, OMR, JOD or JPY).
 */
export const PAGE_CURRENCIES = {
  EGP: { en: "EGP", ar: "ج.م" },
  SAR: { en: "SAR", ar: "ر.س" },
  AED: { en: "AED", ar: "د.إ" },
  QAR: { en: "QAR", ar: "ر.ق" },
  USD: { en: "USD", ar: "دولار" },
  EUR: { en: "EUR", ar: "يورو" },
  GBP: { en: "GBP", ar: "جنيه إسترليني" },
} as const satisfies Record<string, { en: string; ar: string }>;

export type PageCurrency = keyof typeof PAGE_CURRENCIES;
export const DEFAULT_PAGE_CURRENCY: PageCurrency = "EGP";

/**
 * The parts of the messages a visitor sends from the page that the owner can reword. Unset parts use the page language's
 * default (site-messages.ts). `bookNow` may use {business} and {service}.
 */
export const VISITOR_MESSAGE_KEYS = [
  "bookNow",
  "hello", "mode", "dine_in", "delivery", "pickup", "orderNo", "details", "confirms",
  "service", "taxes", "deliveryFees", "total",
  "tableNote", "pickupNote", "pickupLabel",
] as const;
export type VisitorMessageKey = typeof VISITOR_MESSAGE_KEYS[number];
export type VisitorMessages = Partial<Record<VisitorMessageKey, string>>;
export const MAX_VISITOR_MESSAGE_LENGTH = 300;

export const isPageCurrency = (value: unknown): value is PageCurrency =>
  typeof value === "string" && Object.prototype.hasOwnProperty.call(PAGE_CURRENCIES, value);

export function validateProfileVisitorSettings(value: unknown): void {
  if (!value || typeof value !== "object" || Array.isArray(value)) return;
  const profile = value as { currency?: unknown; visitorMessages?: unknown };
  if (profile.currency !== undefined && !isPageCurrency(profile.currency)) throw new DomainError("invalid_profile_currency", 422);
  const messages = profile.visitorMessages;
  if (messages === undefined) return;
  if (!messages || typeof messages !== "object" || Array.isArray(messages)) throw new DomainError("invalid_visitor_messages", 422);
  // `i18n` holds the second-language wording; profile-translations.ts checks it
  const invalid = Object.entries(messages).some(([key, text]) => key !== "i18n" && (!(VISITOR_MESSAGE_KEYS as readonly string[]).includes(key)
    || typeof text !== "string" || text.length > MAX_VISITOR_MESSAGE_LENGTH));
  if (invalid) throw new DomainError("invalid_visitor_messages", 422);
}

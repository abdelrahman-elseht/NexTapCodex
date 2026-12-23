// Owns the owner's view of the WhatsApp message wording (profile-view `visitorMessages`): which parts the editor shows, in
// which group, their owner-facing names, and the example order message built from the current words.
// Excludes validation (workers/.../domain/profile-visitor-settings.ts), the defaults (profile-ui/site/site-messages.ts) and
// the customer page's own message builder (public/profile-assets/site/cart-order.js, which the example matches; tested).
import type { VisitorMessageKey, VisitorMessages } from "@/workers/phase1-foundation/src/domain/profile-visitor-settings";
import { SITE_MESSAGE_DEFAULTS } from "@/workers/phase1-foundation/src/profile-ui/site/site-messages";
import { fillCtaTemplate } from "@/workers/phase1-foundation/src/domain/profile-cta";

export type MessagePart = { key: VisitorMessageKey; en: string; ar: string; long?: boolean };

/** The Book now message: one text with {business} {service} {price} {branch} {link} (domain/profile-cta.ts). */
export const BOOK_NOW_PART: MessagePart = { key: "bookNow", en: "Book now message", ar: "رسالة زر الحجز", long: true };

/** The order message, in the order its lines appear in WhatsApp. */
export const ORDER_PARTS: MessagePart[] = [
  { key: "hello", en: "First line", ar: "السطر الأول", long: true },
  { key: "mode", en: "Order type label", ar: "عنوان نوع الطلب" },
  { key: "dine_in", en: "On-site order", ar: "طلب في المكان" },
  { key: "delivery", en: "Delivery order", ar: "طلب توصيل" },
  { key: "pickup", en: "Pickup order", ar: "طلب استلام" },
  { key: "orderNo", en: "Order number label", ar: "عنوان رقم الطلب" },
  { key: "details", en: "Details label", ar: "عنوان التفاصيل" },
  { key: "tableNote", en: "On-site details", ar: "تفاصيل الطلب في المكان" },
  { key: "pickupNote", en: "Pickup details with no time", ar: "تفاصيل الاستلام بدون وقت" },
  { key: "pickupLabel", en: "Pickup time label", ar: "عنوان وقت الاستلام" },
  { key: "confirms", en: "Line after the items", ar: "السطر بعد الأصناف", long: true },
  { key: "service", en: "Service charge label", ar: "عنوان رسوم الخدمة" },
  { key: "taxes", en: "Tax label", ar: "عنوان الضريبة" },
  { key: "deliveryFees", en: "Delivery fee label", ar: "عنوان رسوم التوصيل" },
  { key: "total", en: "Total label", ar: "عنوان الإجمالي" },
];

/** Every part's text as the page will use it: the owner's words where set and not blank, else the page language's default. */
export function wordsFor(language: "en" | "ar", messages: VisitorMessages | undefined): Record<VisitorMessageKey, string> {
  const defaults = SITE_MESSAGE_DEFAULTS[language];
  return Object.fromEntries(Object.entries(defaults).map(([key, text]) => {
    const own = messages?.[key as VisitorMessageKey]?.trim();
    return [key, own ? own : text];
  })) as Record<VisitorMessageKey, string>;
}

/** The stored value after one edit: a blank part is left out, so the page uses its default. */
export function withPart(messages: VisitorMessages | undefined, key: VisitorMessageKey, text: string): VisitorMessages {
  const next: VisitorMessages = { ...(messages ?? {}) };
  if (text.trim()) next[key] = text;
  else delete next[key];
  return next;
}

/** The example Book now text, as the page builds it at publish (domain/profile-cta.ts fillCtaTemplate). */
export function exampleBookNow(words: Record<VisitorMessageKey, string>, businessName: string, service: string, language: "en" | "ar" = "en", price = ""): string {
  return fillCtaTemplate(words.bookNow, language, { business: businessName, title: service, price, branch: "", link: "" });
}

/** Sample delivery order: what the example message shows besides the owner's words. */
export const EXAMPLE_ORDER = {
  en: { address: "12 Nile Street", item: "Cappuccino", currency: "EGP" },
  ar: { address: "١٢ شارع النيل", item: "كابتشينو", currency: "ج.م" },
} as const;

/** The example delivery order message, line for line as cart-order.js orderMessage builds it (2 items at 60, 20 delivery), in the page currency label. */
export function exampleOrder(language: "en" | "ar", words: Record<VisitorMessageKey, string>, orderNo = "1024", currency?: string): string {
  const sample = EXAMPLE_ORDER[language];
  const money = (minor: number) => `${(minor / 100).toFixed(2)} ${currency ?? sample.currency}`;
  return [
    `${words.hello}\n${words.mode}: ${words.delivery}`,
    `${words.orderNo}: #${orderNo}`,
    `${words.details}: ${sample.address}`,
    `• ${sample.item} × 2 — ${money(12_000)}`,
    words.confirms,
    `${words.deliveryFees}: ${money(2_000)}`,
    `${words.total}: ${money(14_000)}`,
  ].join("\n");
}

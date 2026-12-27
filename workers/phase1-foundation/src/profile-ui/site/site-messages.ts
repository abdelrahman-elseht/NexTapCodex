// The words of the messages a visitor sends from the site page (the Book now WhatsApp text and the WhatsApp order text),
// per page language, with the owner's own wording (profile-view `visitorMessages`) used instead where it is set.
// Owns the defaults and the merge. Excludes validation (domain/profile-visitor-settings.ts) and the scripts that build the
// messages (public/profile-assets/site/services.js and cart-order.js, whose built-in words match these defaults).
import type { VisitorMessageKey, VisitorMessages } from "../../domain/profile-visitor-settings";
import { VISITOR_MESSAGE_KEYS } from "../../domain/profile-visitor-settings";
import type { SiteCopyLanguage } from "./site-copy";

export const SITE_MESSAGE_DEFAULTS: Readonly<Record<SiteCopyLanguage, Readonly<Record<VisitorMessageKey, string>>>> = {
  en: {
    bookNow: "Hi {business}, I'd like to book: {service}",
    hello: "Hello, I would like to ask about:", mode: "Fulfilment", dine_in: "Dine-in", delivery: "Delivery", pickup: "Pickup",
    orderNo: "Order number", details: "Details", confirms: "The business confirms final price and availability.",
    service: "Service", taxes: "Taxes", deliveryFees: "Delivery Fees", total: "Total",
    tableNote: "Served at your table", pickupNote: "The business will confirm pickup time.", pickupLabel: "Pickup",
  },
  ar: {
    bookNow: "مرحبًا {business}، أود حجز: {service}",
    hello: "مرحبًا، أود الاستفسار عن:", mode: "طريقة الاستلام", dine_in: "داخل المكان", delivery: "توصيل", pickup: "استلام",
    orderNo: "رقم الطلب", details: "التفاصيل", confirms: "يؤكد النشاط التجاري السعر النهائي والتوفر.",
    service: "رسوم الخدمة", taxes: "الضرائب", deliveryFees: "رسوم التوصيل", total: "الإجمالي",
    tableNote: "تُقدَّم على طاولتك", pickupNote: "سيؤكد النشاط التجاري وقت الاستلام.", pickupLabel: "استلام",
  },
};

/** Every message part for the page: the owner's text where it is set and not blank, else the language's default. The pickup
 *  time label leaves with the language's comma: cart-order.js writes the time right after it. */
export function siteMessages(language: SiteCopyLanguage, owner: VisitorMessages | undefined): Record<VisitorMessageKey, string> {
  const defaults = SITE_MESSAGE_DEFAULTS[language];
  const messages = Object.fromEntries(VISITOR_MESSAGE_KEYS.map((key) => {
    const text = owner?.[key]?.trim();
    return [key, text ? text : defaults[key]];
  })) as Record<VisitorMessageKey, string>;
  messages.pickupLabel = `${messages.pickupLabel.replace(/[,،]$/, "")}${language === "ar" ? "،" : ","}`;
  return messages;
}

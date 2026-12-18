// Owns where a service's Book now button sends the guest: the page default (profile-view `bookNow`) and each service's own
// choice (`services[].cta`), their validation, and resolving the two into one target with its address and wording.
// Targets: WhatsApp chat, phone call, SMS, email or a web link. The message (and an email's subject) may use the
// placeholders in CTA_FIELDS, which become the page's values when the link is built (profile-ui/site/site-cta.ts).
// The page default's message is the existing `visitorMessages.bookNow` (profile-visitor-settings.ts), so older drafts keep
// their wording. Unset parts of a service's choice follow the page default. Excludes rendering and the owner editor.
import { DomainError } from "./errors";
import { MAX_VISITOR_MESSAGE_LENGTH } from "./profile-visitor-settings";
import { isPlainLabel } from "./profile-labels";

export const CTA_TARGETS = ["whatsapp", "call", "sms", "email", "link"] as const;
export type CtaTarget = typeof CTA_TARGETS[number];
/** The placeholders a message or subject may use. */
export const CTA_FIELDS = ["business", "service", "price", "branch", "link"] as const;
export type CtaField = typeof CTA_FIELDS[number];

/** `address` is a phone number (whatsapp, call, sms), an email address, or an https link, as the target needs. */
export interface ProfileCta { to?: CtaTarget; address?: string; subject?: string; message?: string }

export const MAX_CTA_SUBJECT_LENGTH = 120;
export const MAX_CTA_LINK_LENGTH = 500;
export const MAX_CTA_EMAIL_LENGTH = 254;
/** A service's own button text (`actionLabel`), the same limit as the page's Book now label (profile-labels.ts). */
export const MAX_CTA_LABEL_LENGTH = 18;

const isRecord = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === "object" && !Array.isArray(value);
const isTarget = (value: unknown): value is CtaTarget => typeof value === "string" && (CTA_TARGETS as readonly string[]).includes(value);

/** Phone digits for wa.me, tel: and sms: (an optional leading +, 6 to 15 digits); null when it is not a number. */
export function ctaPhone(value: string): string | null {
  const compact = value.replace(/[\s().-]/g, "");
  return /^\+?\d{6,15}$/.test(compact) ? compact : null;
}

/** WhatsApp's Egyptian local 01x number in international digits; other valid numbers keep their country code. */
export function whatsappPhone(value: string): string | null {
  const phone = ctaPhone(value);
  return phone ? phone.replace(/^\+/, "").replace(/^0(?=1\d{9}$)/, "20") : null;
}

export const isCtaEmail = (value: string): boolean => value.length <= MAX_CTA_EMAIL_LENGTH && /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(value);

export function isCtaLink(value: string): boolean {
  if (value.length > MAX_CTA_LINK_LENGTH || /[\s\\]/.test(value)) return false;
  try { return new URL(value).protocol === "https:"; } catch { return false; }
}

/** True when `address` suits `to`; an empty address is fine except for email and link, which have no page fallback. */
export function ctaAddressFits(to: CtaTarget, address: string): boolean {
  const value = address.trim();
  if (!value) return to !== "email" && to !== "link";
  if (to === "email") return isCtaEmail(value);
  if (to === "link") return isCtaLink(value);
  return ctaPhone(value) !== null;
}

function checkCta(value: unknown, fail: () => never): void {
  if (!isRecord(value)) fail();
  const cta = value as Record<string, unknown>;
  for (const key of Object.keys(cta)) if (!["to", "address", "subject", "message", "i18n"].includes(key)) fail();
  if (cta.to !== undefined && !isTarget(cta.to)) fail();
  if (cta.address !== undefined && (typeof cta.address !== "string" || cta.address.length > MAX_CTA_LINK_LENGTH)) fail();
  if (cta.subject !== undefined && (typeof cta.subject !== "string" || cta.subject.length > MAX_CTA_SUBJECT_LENGTH)) fail();
  if (cta.message !== undefined && (typeof cta.message !== "string" || cta.message.length > MAX_VISITOR_MESSAGE_LENGTH)) fail();
  if (isTarget(cta.to) && typeof cta.address === "string" && cta.address.trim() && !ctaAddressFits(cta.to, cta.address)) fail();
}

/**
 * Checks the page default and each service's choice and button text (plain words, at most 18 characters).
 * 422 `invalid_profile_cta`. Their i18n text is checked by profile-translations.ts.
 */
export function validateProfileCtas(content: unknown): void {
  if (!isRecord(content)) return;
  const fail = (): never => { throw new DomainError("invalid_profile_cta", 422); };
  if (content.bookNow !== undefined) checkCta(content.bookNow, fail);
  if (!Array.isArray(content.services)) return;
  for (const service of content.services) {
    if (!isRecord(service)) continue;
    if (service.cta !== undefined) checkCta(service.cta, fail);
    const label = service.actionLabel;
    if (label !== undefined && (typeof label !== "string" || label.length > MAX_CTA_LABEL_LENGTH || !isPlainLabel(label))) fail();
  }
}

/** What the placeholders become. `title` is the service name; `price` its card price ("60.00 EGP"), "" when none. */
export interface CtaValues { business: string; title: string; price: string; branch: string; link: string }

/**
 * Fills {business} {service} {price} {branch} {link}. When the text has no {price}, {service} carries the price too
 * ("Latte, from 60.00 EGP"), as messages written before {price} existed expect. Shared by the page (site-cta.ts) and the
 * owner app's live example, so both read the same.
 */
export function fillCtaTemplate(template: string, language: "en" | "ar", values: CtaValues): string {
  const price = values.price.trim();
  const withPrice = !price ? values.title : language === "ar" ? `${values.title}، من ${price}` : `${values.title}, from ${price}`;
  const filled: Record<string, string> = {
    business: values.business,
    service: /\{price\}/.test(template) ? values.title : withPrice,
    price,
    branch: values.branch,
    link: values.link,
  };
  return template.replace(/\{(business|service|price|branch|link)\}/g, (_, key: string) => filled[key] ?? "");
}

/** A service's Book now, with every unset part taken from the page default. `message` and `subject` may be empty. */
export function resolvedCta(page: ProfileCta | undefined, own: ProfileCta | undefined, defaultMessage: string): Required<ProfileCta> {
  const to = own?.to ?? page?.to ?? "whatsapp";
  const sameTarget = !own?.to || own.to === (page?.to ?? "whatsapp");
  const ownAddress = own?.address?.trim();
  const address = ownAddress || (sameTarget ? page?.address?.trim() ?? "" : "");
  return {
    to,
    address,
    subject: own?.subject?.trim() || page?.subject?.trim() || "",
    message: own?.message?.trim() || defaultMessage,
  };
}

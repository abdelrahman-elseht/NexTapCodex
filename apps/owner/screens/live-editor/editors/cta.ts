// Owns the owner's view of where Book now sends a guest (profile-view `bookNow` and `services[].cta`): the target names,
// what the address box asks for, writing one part of a choice, the starter messages, the live example and the Done check.
// Excludes the server rules and the link itself (workers/.../domain/profile-cta.ts, profile-ui/site/site-cta.ts) and the UI
// (cta-fields.tsx). The example uses the same fill function as the page, so the owner sees what the guest's phone gets.
import {
  MAX_CTA_LABEL_LENGTH, MAX_CTA_SUBJECT_LENGTH, ctaAddressFits, fillCtaTemplate,
  type CtaTarget, type ProfileCta,
} from "@/workers/phase1-foundation/src/domain/profile-cta";
import { isPlainLabel } from "@/workers/phase1-foundation/src/domain/profile-labels";
import { pick, type Locale } from "../copy";
import type { ProfileModel, ProfileService } from "../profile-model";

export type { CtaTarget, ProfileCta };
export { MAX_CTA_LABEL_LENGTH, MAX_CTA_SUBJECT_LENGTH };

export const TARGET_NAMES: Record<CtaTarget, [en: string, ar: string]> = {
  whatsapp: ["WhatsApp", "واتساب"],
  call: ["Call", "اتصال"],
  sms: ["SMS", "رسالة SMS"],
  email: ["Email", "بريد"],
  link: ["Link", "رابط"],
};

/** Targets that send a message (call and link open without one). */
export const hasMessage = (to: CtaTarget): boolean => to === "whatsapp" || to === "sms" || to === "email";

export const PLACEHOLDERS: Array<{ token: string; en: string; ar: string }> = [
  { token: "{business}", en: "Business name", ar: "اسم النشاط" },
  { token: "{service}", en: "Service", ar: "الخدمة" },
  { token: "{price}", en: "Price", ar: "السعر" },
  { token: "{branch}", en: "Branch", ar: "الفرع" },
  { token: "{link}", en: "Page link", ar: "رابط الصفحة" },
];

/** Ready messages the owner can start from, in the page's language. */
export const STARTERS: Record<"en" | "ar", string[]> = {
  en: [
    "Hi {business}, I'd like to book: {service}",
    "Hello! Is {service} ({price}) available today at {branch}?",
    "Hi {business}, I saw {service} on your page and would like to know more.",
  ],
  ar: [
    "مرحبًا {business}، أود حجز: {service}",
    "مرحبًا! هل {service} ({price}) متاح اليوم في {branch}؟",
    "مرحبًا {business}، رأيت {service} على صفحتكم وأود معرفة المزيد.",
  ],
};

/** The page's own WhatsApp number as the owner typed it (wa.me links shown as the number). */
export function pageWhatsapp(model: ProfileModel): string {
  const value = (model.contact.whatsapp ?? "").trim();
  return /wa\.me\/\+?(\d+)/.exec(value)?.[1] ?? value;
}

/** The address a target uses when its box is left empty; "" when it needs one (email, link) or the page has none. */
export function fallbackAddress(model: ProfileModel, to: CtaTarget, page?: ProfileCta): string {
  if (page?.address?.trim() && (page.to ?? "whatsapp") === to) return page.address.trim();
  if (to === "whatsapp") return pageWhatsapp(model) || model.contact.phone.trim();
  if (to === "call" || to === "sms") return model.contact.phone.trim();
  return "";
}

/** The choice after one edit; blank parts are left out, and an empty choice is removed. */
export function withCtaPart(cta: ProfileCta | undefined, key: keyof ProfileCta, value: string | undefined): ProfileCta | undefined {
  const next: Record<string, unknown> = { ...(cta ?? {}) };
  if (value && (key === "to" || value.trim())) next[key] = value;
  else delete next[key];
  const keys = Object.keys(next).filter((name) => name !== "i18n");
  return keys.length || next.i18n ? next as ProfileCta : undefined;
}

/** The example the guest's phone would get, with the first branch and a sample page link. */
export function exampleMessage(model: ProfileModel, template: string, service: ProfileService | undefined): string {
  const language = model.language;
  return fillCtaTemplate(template, language, {
    business: model.businessName || pick(language, "Your business", "نشاطك"),
    title: service?.title || pick(language, "Service", "الخدمة"),
    price: service?.price ?? "",
    branch: model.branches[0]?.name?.trim() || model.location?.trim() || "",
    link: pick(language, "(your page link)", "(رابط صفحتك)"),
  });
}

/** One sentence when the choice can't be saved, else null. */
export function ctaProblem(cta: ProfileCta | undefined, locale: Locale): string | null {
  if (!cta) return null;
  const to = cta.to;
  const address = cta.address?.trim() ?? "";
  if (to && !ctaAddressFits(to, address)) {
    if (to === "email") return address ? pick(locale, "Enter a full email address.", "أدخل بريدًا إلكترونيًا كاملًا.") : pick(locale, "Enter the email address bookings go to.", "أدخل البريد الذي تصل إليه الحجوزات.");
    if (to === "link") return address ? pick(locale, "The link must start with https://.", "يجب أن يبدأ الرابط بـ https://.") : pick(locale, "Paste the booking link, starting with https://.", "الصق رابط الحجز بحيث يبدأ بـ https://.");
    return pick(locale, "Enter a phone number with digits only, such as 01012345678.", "أدخل رقم هاتف بالأرقام فقط، مثل 01012345678.");
  }
  if ((cta.subject ?? "").length > MAX_CTA_SUBJECT_LENGTH) return pick(locale, `Keep the email subject to ${MAX_CTA_SUBJECT_LENGTH} characters.`, `اجعل عنوان البريد بحد أقصى ${MAX_CTA_SUBJECT_LENGTH} حرفًا.`);
  return null;
}

/** The service's own button text: at most 18 characters, plain words. */
export function actionLabelProblem(text: string | undefined, locale: Locale): string | null {
  if (!text) return null;
  if (text.length > MAX_CTA_LABEL_LENGTH) return pick(locale, `Keep the button text to ${MAX_CTA_LABEL_LENGTH} characters.`, `اجعل نص الزر بحد أقصى ${MAX_CTA_LABEL_LENGTH} حرفًا.`);
  return !isPlainLabel(text) ? pick(locale, "Button text: remove < > \" ` and \\.", "نص الزر: احذف الرموز < > \" ` و\\.") : null;
}

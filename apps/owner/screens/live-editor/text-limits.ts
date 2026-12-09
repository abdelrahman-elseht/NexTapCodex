// Owns the character limits for public page card text, sized to the fixed prototype cards at 390px wide.
// Excludes rendering and per-section rules; validation.ts and the card editors apply these numbers.
import type { Locale } from "./copy";
import { pick } from "./copy";

export type TextLimit = { max: number; en: string; ar: string };

export const TEXT_LIMITS = {
  serviceTitle: { max: 32, en: "Service name", ar: "اسم الخدمة" },
  serviceDescription: { max: 125, en: "Service description", ar: "وصف الخدمة" },
  serviceBackTitle: { max: 31, en: "Back of the card title", ar: "عنوان خلف البطاقة" },
  serviceBullet: { max: 45, en: "Bullet point", ar: "النقطة" },
  topPickLine: { max: 18, en: "Name line", ar: "سطر الاسم" },
  topPickDescription: { max: 95, en: "Top pick description", ar: "وصف الاختيار المميز" },
  locationName: { max: 24, en: "Branch name", ar: "اسم الفرع" },
  locationAddress: { max: 95, en: "Address", ar: "العنوان" },
  reviewNote: { max: 60, en: "Note under the name", ar: "الملاحظة تحت الاسم" },
  offerTitle: { max: 28, en: "Offer title", ar: "عنوان العرض" },
  offerDescription: { max: 74, en: "Offer description", ar: "وصف العرض" },
} as const satisfies Record<string, TextLimit>;

/** The offer card has room for three text lines: a one-line title (14 characters) with a two-line description,
 * or a two-line title with a one-line description (37 characters). Returns the description limit for this title. */
export function offerDescriptionMax(title: string): number {
  return title.trim().length > 14 ? 37 : TEXT_LIMITS.offerDescription.max;
}

/** Service bullets on the card back: at most three, the prototype has room for three short lines. */
export const MAX_SERVICE_BULLETS = 3;
/** A top pick name may use two lines; the second line is typed in its own field. */
export const MAX_TOP_PICK_NAME_LINES = 2;

export function isOverLimit(value: string, limit: TextLimit): boolean {
  return value.length > limit.max;
}

/** One plain sentence for the first field over its limit, or null when every field fits. */
export function firstOverLimit(checks: Array<[TextLimit, string]>, locale: Locale): string | null {
  const over = checks.find(([limit, value]) => isOverLimit(value, limit));
  if (!over) return null;
  const [limit] = over;
  const label = pick(locale, limit.en, limit.ar);
  return pick(locale, `${label} must be ${limit.max} characters or fewer.`, `يجب ألا يتجاوز ${label} ${limit.max} حرفاً.`);
}

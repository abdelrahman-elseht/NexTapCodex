// Owns the English and Arabic copy helper for live editor screens and editors.
// Excludes translated content from the business profile, which is stored in the draft as-is.
export type Locale = "en" | "ar";

export function pick(locale: Locale, en: string, ar: string): string {
  return locale === "ar" ? ar : en;
}

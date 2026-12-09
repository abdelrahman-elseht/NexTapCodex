// Owns the render-time fallback for optional second-language text; excludes validation (catalog-validation.ts) and persistence.
// A page writes its own language and may omit the other one; a missing value falls back to the page's primary language.
export type LocalizedValue = Partial<Record<"en" | "ar", string>>;

export function localizedText(value: LocalizedValue | null | undefined, language: "en" | "ar", primary: "en" | "ar"): string {
  return value?.[language]?.trim() || value?.[primary]?.trim() || "";
}

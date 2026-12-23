// Owns display and selection of business-type catalog field suggestions.
import { Button } from "@/apps/shared/components/ui/button";
import type { CustomField, Locale } from "./catalog-model";

export type FieldSuggestion = Pick<CustomField, "fieldKey" | "label" | "valueType">;
export function SuggestedFields({ suggestions, fields, locale, saving, onAdd }: { suggestions: FieldSuggestion[]; fields: CustomField[]; locale: Locale; saving: boolean; onAdd: (suggestion: FieldSuggestion) => void }) {
  const missing = suggestions.filter((suggestion) => !fields.some((field) => field.fieldKey === suggestion.fieldKey));
  if (!missing.length) return null;
  return <section className="grid gap-2 rounded-md border p-3" aria-label={locale === "en" ? "Suggested fields for your business type" : "حقول مقترحة لنوع نشاطك"}>
    <h2 className="font-medium">{locale === "en" ? "Suggested fields for your business type" : "حقول مقترحة لنوع نشاطك"}</h2>
    {missing.map((suggestion) => <div key={suggestion.fieldKey} className="flex flex-wrap items-center justify-between gap-2 text-sm">
      <span>{suggestion.label[locale] || suggestion.fieldKey}</span>
      <Button type="button" variant="outline" disabled={saving} onClick={() => onAdd(suggestion)}>{locale === "en" ? "Add field" : "إضافة حقل"}</Button>
    </div>)}
  </section>;
}

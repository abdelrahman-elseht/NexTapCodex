// Owns the page step: the page header preview in the template colours, the four fields with their status looks, and the
// style choice (three suggestions, or all of them). Excludes saving (use-onboarding.ts) and the confirm sheet (the screen).
import type { OnboardingCopy } from "../copy";
import { FieldRow } from "../field-row";
import { statusOf, PAGE_FIELDS } from "../fields";
import { HeaderPreview } from "../page-preview";
import { TemplateChooser } from "../template-chips";
import type { FieldStatuses, Locale, TextFieldKey } from "../types";

type Props = {
  t: OnboardingCopy; locale: Locale; values: Record<TextFieldKey, string>; fields: FieldStatuses; aiFilled: ReadonlySet<TextFieldKey>; personName: string; foundByAi: boolean;
  templateId: string | null; logoUrl: string; coverUrl: string; suggested: string[]; picked: string | null; fixed: string | null;
  onEdit: (key: TextFieldKey, value: string) => void; onConfirm: (key: TextFieldKey) => void; onPick: (id: string) => void;
};

export function PageStep({ t, locale, values, fields, aiFilled, personName, foundByAi, templateId, logoUrl, coverUrl, suggested, picked, fixed, onEdit, onConfirm, onPick }: Props) {
  const name = values.nameAr || values.nameEn;
  return (
    <div className="grid gap-3">
      <h1 className="text-xl font-semibold leading-snug">{foundByAi ? t.page.found(personName) : t.page.plain(personName)}</h1>
      <HeaderPreview templateId={templateId} name={locale === "ar" ? values.nameAr || name : values.nameEn || name} tagline={values.tagline} logoUrl={logoUrl} coverUrl={coverUrl} />
      {PAGE_FIELDS.map((key, index) => (
        <FieldRow key={key} id={`ob-${key}`} label={t.page.fields[key]} value={values[key]} status={statusOf(fields, key)} tags={t.page.tags}
          fromPhotos={aiFilled.has(key)} index={aiFilled.has(key) ? index : undefined} confirmLabel={t.confirmField}
          onChange={(value) => onEdit(key, value)} onConfirm={() => onConfirm(key)} />
      ))}
      <TemplateChooser t={t} locale={locale} suggested={suggested} picked={picked} fixed={fixed} onPick={onPick} />
    </div>
  );
}

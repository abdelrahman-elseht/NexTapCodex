// Owns the page step: the page header preview in the template colours, the five fields with their status looks (name in Arabic and
// English, tagline, area, hours), and the style choice (cards rendering the owner's own page; template-cards.tsx).
// Excludes saving (use-onboarding.ts) and the confirm sheet and full-screen preview (the screen).
import type { OnboardingCopy } from "../copy";
import { FieldRow } from "../field-row";
import { statusOf, PAGE_FIELDS } from "../fields";
import { HeaderPreview } from "../page-preview";
import type { FrameTarget } from "../site-frame";
import { StyleChooser } from "../template-cards";
import type { FieldStatuses, Locale, TextFieldKey } from "../types";

type Props = {
  t: OnboardingCopy; locale: Locale; values: Record<TextFieldKey, string>; fields: FieldStatuses; aiFilled: ReadonlySet<TextFieldKey>; personName: string; foundByAi: boolean;
  templateId: string | null; logoUrl: string; coverUrl: string; target: FrameTarget; nonce: number; suggested: string[]; closest: string | null; picked: string | null; fixed: string | null;
  onEdit: (key: TextFieldKey, value: string) => void; onConfirm: (key: TextFieldKey) => void; onPick: (id: string) => void; onPreview: (id: string) => void;
};

export function PageStep({ t, locale, values, fields, aiFilled, personName, foundByAi, templateId, logoUrl, coverUrl, target, nonce, suggested, closest, picked, fixed, onEdit, onConfirm, onPick, onPreview }: Props) {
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
      <StyleChooser t={t} target={target} nonce={nonce} suggested={suggested} closest={closest} picked={picked} fixed={fixed} onPick={onPick} onPreview={onPreview} />
    </div>
  );
}

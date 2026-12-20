// Owns the contact step: the page's buttons in the template colours, how customers book, and the number, hours and address
// fields (the number is always red until confirmed when the AI filled it). Excludes saving (use-onboarding.ts).
import type { OnboardingCopy } from "../copy";
import { FieldRow } from "../field-row";
import { CONTACT_FIELDS, statusOf, type BookingWay } from "../fields";
import { ButtonsPreview } from "../page-preview";
import type { FieldStatuses, TextFieldKey } from "../types";

const WAYS: BookingWay[] = ["whatsapp", "call", "none"];

type Props = {
  t: OnboardingCopy; values: Record<TextFieldKey, string>; fields: FieldStatuses; aiFilled: ReadonlySet<TextFieldKey>; templateId: string | null; way: BookingWay;
  onWay: (way: BookingWay) => void; onEdit: (key: TextFieldKey, value: string) => void; onConfirm: (key: TextFieldKey) => void;
};

export function ContactStep({ t, values, fields, aiFilled, templateId, way, onWay, onEdit, onConfirm }: Props) {
  return (
    <div className="grid gap-3">
      <h1 className="text-xl font-semibold">{t.contact.title}</h1>
      <ButtonsPreview templateId={templateId} bookLabel={t.contact.bookLabel[way]} menuLabel={t.contact.menuButton} hoursLine={`${t.contact.hoursPrefix}${values.hours || "—"}`} />
      <fieldset className="grid gap-1.5">
        <legend className="mb-1.5 text-sm font-semibold">{t.contact.howBook}</legend>
        <div className="flex gap-1.5" role="radiogroup" aria-label={t.contact.howBook}>
          {WAYS.map((item) => (
            <button key={item} type="button" role="radio" aria-checked={way === item} onClick={() => onWay(item)}
              className={`min-h-11 flex-1 rounded-[10px] border-2 bg-background px-1 text-sm font-semibold ${way === item ? "border-foreground" : "border-border"}`}>
              {t.contact.ways[item]}
            </button>
          ))}
        </div>
      </fieldset>
      {CONTACT_FIELDS.map((key, index) => (
        <FieldRow key={key} id={`ob-${key}`} label={t.contact.fields[key]} value={values[key]} status={statusOf(fields, key)} tags={t.page.tags}
          fromPhotos={aiFilled.has(key)} index={aiFilled.has(key) ? index : undefined} confirmLabel={t.confirmField} inputMode={key === "phone" ? "tel" : "text"}
          {...(key === "address" ? { placeholder: t.contact.addressPlaceholder } : {})}
          onChange={(value) => onEdit(key, value)} onConfirm={() => onConfirm(key)} />
      ))}
    </div>
  );
}

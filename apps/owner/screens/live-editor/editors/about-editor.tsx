// Owns the About section editor: heading and description.
// Excludes saving (the dialog footer) and the field rules (validation.ts).
import { Input } from "@/apps/shared/components/ui/input";
import { pick } from "../copy";
import { AutoTextarea, Field } from "./controls";
import type { EditorProps } from "./types";

export function AboutEditor({ ctx, model, onChange }: EditorProps) {
  const { locale } = ctx;
  const about = model.about;
  return (
    <div className="grid gap-5">
      <Field id="about-heading" label={pick(locale, "Heading (optional)", "العنوان (اختياري)")}>
        <Input
          id="about-heading"
          className="h-11 text-base"
          value={about.heading ?? ""}
          placeholder={pick(locale, `About ${model.businessName || "your business"}`, `عن ${model.businessName || "نشاطك"}`)}
          onChange={(event) => onChange({ ...model, about: { ...about, heading: event.target.value } })}
        />
      </Field>
      <Field id="about-body" label={pick(locale, "Description", "الوصف")}>
        <AutoTextarea id="about-body" rows={5} value={about.body} onChange={(event) => onChange({ ...model, about: { ...about, body: event.target.value } })} />
      </Field>
    </div>
  );
}

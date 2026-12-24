// Owns the update banner editor: label, age, and message shown at the top of the profile, and whether it changes today's hours.
// Excludes saving (the dialog footer). Empty fields clear the banner text but keep the section in place.
import { Input } from "@/apps/shared/components/ui/input";
import { pick } from "../copy";
import { AutoTextarea, Field } from "./controls";
import { TodayHoursQuestion } from "./today-hours-question";
import type { EditorProps } from "./types";

export function UpdateEditor({ ctx, model, onChange }: EditorProps) {
  const { locale } = ctx;
  const update = model.update ?? { label: "", age: "", message: "" };
  const set = (patch: Partial<typeof update>) => onChange({ ...model, update: { ...update, ...patch } });
  return (
    <div className="grid gap-5">
      <Field id="update-label" label={pick(locale, "Label", "العنوان الصغير")}>
        <Input id="update-label" className="h-11 text-base" value={update.label} onChange={(event) => set({ label: event.target.value })} />
      </Field>
      <Field id="update-age" label={pick(locale, "When", "متى")}>
        <Input id="update-age" className="h-11 text-base" value={update.age} onChange={(event) => set({ age: event.target.value })} />
      </Field>
      <Field id="update-message" label={pick(locale, "Message", "الرسالة")}>
        <AutoTextarea id="update-message" rows={3} value={update.message} onChange={(event) => set({ message: event.target.value })} />
      </Field>
      <TodayHoursQuestion locale={locale} model={model} onChange={onChange} />
    </div>
  );
}

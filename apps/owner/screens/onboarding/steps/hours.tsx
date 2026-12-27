// Owns the page step's second screen: when the business is open (hours-field.tsx) and the About section, closed until the owner opens it
// (its heading and text, same limits). Both are optional. Excludes saving (use-onboarding.ts) and the other screens.
import { useState } from "react";
import { Input } from "@/apps/shared/components/ui/input";
import { Textarea } from "@/apps/shared/components/ui/textarea";
import type { ProfileModel } from "@/apps/owner/screens/live-editor/profile-model";
import { ABOUT_LIMITS, readAbout, writeAbout } from "../about";
import type { OnboardingCopy } from "../copy";
import { OpenRow } from "../open-row";
import type { FieldStatus, Locale, TextFieldKey } from "../types";
import { HoursField } from "./hours-field";

export type HoursScreenProps = {
  t: OnboardingCopy; locale: Locale; model: ProfileModel; values: Record<TextFieldKey, string>; hoursStatus: FieldStatus; hoursHint: string;
  onConfirm: (key: TextFieldKey) => void; onHours: (change: (model: ProfileModel) => ProfileModel) => void; onModel: (change: (model: ProfileModel) => ProfileModel) => void;
};

export function HoursScreen({ t, locale, model, values, hoursStatus, hoursHint, onConfirm, onHours, onModel }: HoursScreenProps) {
  const about = readAbout(model);
  const [open, setOpen] = useState(false);
  const summary = about.body.trim() || about.heading.trim();
  return (
    <div className="grid gap-3">
      <div className="grid gap-1">
        <h1 className="text-xl font-semibold leading-snug">{t.page.hours.title}</h1>
        <p className="text-[15px] text-muted-foreground">{t.page.hours.sub}</p>
      </div>
      <HoursField t={t} locale={locale} model={model} status={hoursStatus} hint={hoursHint} onEdit={onHours} onConfirm={() => onConfirm("hours")} />
      <section className="grid gap-1 pt-2" aria-label={t.page.about.title} data-field="about">
        <h2 className="flex items-baseline gap-2 text-lg font-semibold">{t.page.about.title}<span className="text-sm font-normal text-muted-foreground">{t.page.about.optional}</span></h2>
        <OpenRow ariaLabel={`${t.page.about.title}: ${summary || t.page.about.summary}`} open={open} onToggle={() => setOpen(!open)}
          summary={summary ? <bdi className="line-clamp-2">{summary}</bdi> : <span className="text-muted-foreground">{t.page.about.summary}</span>}>
          <label className="grid gap-1.5 text-sm font-semibold">
            {t.page.about.heading}
            <Input id="ob-about-heading" dir="auto" value={about.heading} maxLength={ABOUT_LIMITS.heading} placeholder={t.page.about.headingHint(values.nameAr || values.nameEn)}
              className="h-12 rounded-[10px] px-3 text-base font-normal" onChange={(event) => onModel((current) => writeAbout(current, { heading: event.target.value }))} />
          </label>
          <label className="grid gap-1.5 text-sm font-semibold">
            {t.page.about.body}
            <Textarea id="ob-about-body" dir="auto" rows={5} value={about.body} maxLength={ABOUT_LIMITS.body} className="rounded-[10px] px-3 py-2 text-base font-normal"
              onChange={(event) => onModel((current) => writeAbout(current, { body: event.target.value }))} />
          </label>
        </OpenRow>
      </section>
    </div>
  );
}

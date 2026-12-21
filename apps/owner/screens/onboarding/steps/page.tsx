// Owns the page step: the top of the owner's real page (logo, cover, name, area and the live open status, as the Worker draws it for guests),
// the fields it is made of (name in Arabic and English, area, opening hours), the About section, and the style choice (cards rendering the owner's
// own page; template-cards.tsx). Excludes saving (use-onboarding.ts), the hours editor (hours-field.tsx) and the confirm sheet and full-screen preview (the screen).
import { Textarea } from "@/apps/shared/components/ui/textarea";
import { Input } from "@/apps/shared/components/ui/input";
import type { ProfileModel } from "@/apps/owner/screens/live-editor/profile-model";
import { ABOUT_LIMITS, readAbout, writeAbout } from "../about";
import type { OnboardingCopy } from "../copy";
import { FieldRow, LOOK } from "../field-row";
import { statusOf } from "../fields";
import { pageSrc, ScaledSiteFrame, type FrameTarget } from "../site-frame";
import { StyleChooser } from "../template-cards";
import type { DrawOptions } from "../browser-preview";
import type { FieldStatuses, Locale, TextFieldKey } from "../types";
import { HoursField } from "./hours-field";

/** The page's brand bar and hero: 66 px and 394 px of the 390 px wide page. */
const HERO_HEIGHT = 470;
const TEXT_FIELDS = ["nameAr", "nameEn", "area"] as const satisfies readonly TextFieldKey[];

type Props = {
  t: OnboardingCopy; locale: Locale; model: ProfileModel; values: Record<TextFieldKey, string>; fields: FieldStatuses; aiFilled: ReadonlySet<TextFieldKey>; personName: string; foundByAi: boolean;
  hoursHint: string; templateId: string | null; target: FrameTarget; nonce: number; ready: boolean; /** The style cards' own load: a new logo or cover only (use-preview-nonce.ts). */ cardNonce: number; cardsReady: boolean; /** Draws the page in the browser (browser-preview.ts); null: the frames load the Worker's preview. */ draw?: ((options?: DrawOptions) => string | null) | null; /** The browser drawing is still loading (site-frame.tsx `waiting`). */ waiting?: boolean; suggested: string[]; closest: string | null; picked: string | null; fixed: string | null;
  onEdit: (key: TextFieldKey, value: string) => void; onConfirm: (key: TextFieldKey) => void; onHours: (change: (model: ProfileModel) => ProfileModel) => void;
  onModel: (change: (model: ProfileModel) => ProfileModel) => void; onPick: (id: string) => void; onPreview: (id: string) => void;
};

export function PageStep({ t, locale, model, values, fields, aiFilled, personName, foundByAi, hoursHint, templateId, target, nonce, ready, cardNonce, cardsReady, draw = null, waiting = false, suggested, closest, picked, fixed, onEdit, onConfirm, onHours, onModel, onPick, onPreview }: Props) {
  const about = readAbout(model);
  const aboutLook = LOOK[about.body.trim() ? "ok" : "empty"].input;
  return (
    <div className="grid gap-3">
      <h1 className="text-xl font-semibold leading-snug">{foundByAi ? t.page.found(personName) : t.page.plain(personName)}</h1>
      <figure className="mx-auto grid w-full max-w-[390px] gap-1.5" data-testid="hero-preview">
        <div className="overflow-hidden rounded-xl border">
          {ready
            ? <ScaledSiteFrame src={pageSrc(target, { template: templateId, nonce })} draw={draw ? () => draw({ template: templateId }) : null} waiting={waiting} title={t.page.preview} loadingLabel={t.styles.loading} retryLabel={t.styles.failed} height={HERO_HEIGHT} />
            : <p role="status" className="p-4 text-sm text-muted-foreground">{t.styles.loading}</p>}
        </div>
        <figcaption className="text-xs text-muted-foreground">{t.page.preview}</figcaption>
      </figure>
      {TEXT_FIELDS.map((key, index) => (
        <FieldRow key={key} id={`ob-${key}`} label={t.page.fields[key]} value={values[key]} status={statusOf(fields, key)} tags={t.page.tags}
          fromPhotos={aiFilled.has(key)} index={aiFilled.has(key) ? index : undefined} confirmLabel={t.confirmField}
          onChange={(value) => onEdit(key, value)} onConfirm={() => onConfirm(key)} />
      ))}
      <HoursField t={t} locale={locale} model={model} status={statusOf(fields, "hours")} hint={hoursHint} onEdit={onHours} onConfirm={() => onConfirm("hours")} />
      <section className="grid gap-2" aria-label={t.page.about.title} data-field="about">
        <div className="flex min-h-6 items-center justify-between gap-2">
          <h2 className="text-sm font-semibold">{t.page.about.title}</h2>
          {!about.body.trim() && <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${LOOK.empty.tag}`}>{t.page.tags.empty}</span>}
        </div>
        <label className="grid gap-1.5 text-xs text-muted-foreground">
          {t.page.about.heading}
          <Input id="ob-about-heading" dir="auto" value={about.heading} maxLength={ABOUT_LIMITS.heading} placeholder={t.page.about.headingHint(values.nameAr || values.nameEn)}
            className="h-12 rounded-[10px] border border-input bg-background px-3 text-base text-foreground" onChange={(event) => onModel((current) => writeAbout(current, { heading: event.target.value }))} />
        </label>
        <label className="grid gap-1.5 text-xs text-muted-foreground">
          {t.page.about.body}
          <Textarea id="ob-about-body" dir="auto" rows={5} value={about.body} maxLength={ABOUT_LIMITS.body} className={`rounded-[10px] px-3 py-2 text-base text-foreground ${aboutLook}`}
            onChange={(event) => onModel((current) => writeAbout(current, { body: event.target.value }))} />
        </label>
      </section>
      <StyleChooser t={t} target={target} nonce={cardNonce} ready={cardsReady} draw={draw} waiting={waiting} suggested={suggested} closest={closest} picked={picked} fixed={fixed} onPick={onPick} onPreview={onPreview} />
    </div>
  );
}

// Owns the profile hero editor: business name, location, rating, open status, the Arabic/English button setting, logo, and cover.
// Excludes saving (the dialog footer) and the name rule (validation.ts).
import { Input } from "@/apps/shared/components/ui/input";
import { pick, type Locale } from "../copy";
import { PhotoPicker } from "./photo-picker";
import { Field, RatingPicker, Segmented, SwitchRow } from "./controls";
import type { EditorProps } from "./types";

const STATUS_PRESETS: Record<Locale, string[]> = {
  en: ["Open today", "Open now", "Closed today"],
  ar: ["مفتوح اليوم", "مفتوح الآن", "مغلق اليوم"],
};

export function HeroEditor({ ctx, model, onChange }: EditorProps) {
  const { locale } = ctx;
  const presets = STATUS_PRESETS[model.language === "ar" ? "ar" : "en"];
  const statusOptions = (presets.includes(model.openStatus) || !model.openStatus ? presets : [...presets, model.openStatus])
    .map((value) => ({ value, label: value }));
  const hasHours = Boolean(model.openingWeek?.intervals?.length || model.openingExceptions?.length);
  return (
    <div className="grid gap-5">
      <Field id="hero-name" label={pick(locale, "Business name", "اسم النشاط")}>
        <Input id="hero-name" className="h-11 text-base" value={model.businessName} onChange={(event) => onChange({ ...model, businessName: event.target.value })} />
      </Field>
      <Field id="hero-location" label={pick(locale, "Location", "الموقع")}>
        <Input id="hero-location" className="h-11 text-base" value={model.location} onChange={(event) => onChange({ ...model, location: event.target.value })} />
      </Field>
      <div className="grid gap-2">
        <span className="text-sm font-medium">{pick(locale, "Open status", "حالة الفتح")}</span>
        <Segmented
          label={pick(locale, "Open status", "حالة الفتح")}
          value={model.openStatus || presets[0]!}
          options={statusOptions}
          onChange={(openStatus) => onChange({ ...model, openStatus })}
        />
        {hasHours && (
          <p className="text-xs text-muted-foreground">
            {pick(locale, "Your opening hours are set, so the page shows Open now or Closed now by itself.", "مواعيد العمل محددة، لذلك تعرض الصفحة مفتوح الآن أو مغلق الآن تلقائيًا.")}
          </p>
        )}
      </div>
      <div className="grid gap-2">
        <span className="text-sm font-medium">{pick(locale, "Rating", "التقييم")}</span>
        <RatingPicker locale={locale} value={model.rating} onChange={(rating) => onChange({ ...model, rating })} />
      </div>
      <div className="grid gap-1">
        <SwitchRow
          checked={model.languageSwitch === true}
          onCheckedChange={(languageSwitch) => onChange({ ...model, languageSwitch })}
          label={pick(locale, "Arabic and English button", "زر العربية والإنجليزية")}
        />
        <p className="text-xs text-muted-foreground">
          {model.languageSwitch === true
            ? pick(locale, "Visitors can switch your page's language. Write the other language with the button at the top of each section; anything left empty shows as it is.", "يمكن للزوار تبديل لغة صفحتك. اكتب اللغة الأخرى من الزر أعلى كل قسم، وما تتركه فارغًا يظهر كما هو.")
            : pick(locale, "Off: your page shows in one language.", "مغلق: صفحتك تظهر بلغة واحدة.")}
        </p>
      </div>
      <PhotoPicker ctx={ctx} slot="logo" label={pick(locale, "Logo", "الشعار")} image={model.logo} alt={model.businessName || "Logo"} onChange={(logo) => onChange({ ...model, logo })} />
      <PhotoPicker ctx={ctx} slot="cover" label={pick(locale, "Cover photo", "صورة الغلاف")} image={model.cover} alt={model.businessName || "Cover"} onChange={(cover) => onChange({ ...model, cover })} />
    </div>
  );
}

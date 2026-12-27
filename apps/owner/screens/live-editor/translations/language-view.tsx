// Owns how a screen shows one of a page's two languages: which languages to offer (the one guests see first at the front),
// the "English | العربية" switch that names them, and the page as guests reading one of them get it, for a picture.
// Excludes which fields have text per language (translation-fields.ts) and saving.
import { otherLanguage, translatedProfile, type PageLanguage } from "@/workers/phase1-foundation/src/domain/profile-translations";
import { pick, type Locale } from "../copy";
import { Segmented } from "../editors/controls";
import type { ProfileModel } from "../profile-model";
import { guestLanguageOf, secondTextShown } from "./translation-fields";

/** Both languages when guests can see the one the page is not written in, else only the page's own. */
export function languagesShown(model: ProfileModel): PageLanguage[] {
  if (!secondTextShown(model)) return [model.language];
  const first = guestLanguageOf(model);
  return [first, otherLanguage(first)];
}

export const languageName = (language: PageLanguage, locale: Locale): string =>
  language === "ar" ? pick(locale, "Arabic", "العربية") : pick(locale, "English", "الإنجليزية");

/** The page in `language`, drawn as it is: no language button and no swap to the guest's first language. */
export function pageIn(model: ProfileModel, language: PageLanguage): ProfileModel {
  return { ...translatedProfile(model, language), languageSwitch: false, guestLanguage: language };
}

/** Each language is written in its own letters, so it is found whatever language the app is in. */
export function LanguageSwitch({ locale, value, languages, onChange }: {
  locale: Locale;
  value: PageLanguage;
  languages: PageLanguage[];
  onChange: (next: PageLanguage) => void;
}) {
  return <Segmented label={pick(locale, "Language of these words", "لغة هذا الكلام")} value={value}
    options={languages.map((language) => ({ value: language, label: language === "ar" ? "العربية" : "English" }))} onChange={onChange} />;
}

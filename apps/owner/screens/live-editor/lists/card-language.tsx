// Owns a list card's words in the language the page is not written in: a named box for each, what guests see where one is
// left empty, and the word suggestions (../translations/translate-button.tsx). Photos, prices and links are one for both
// languages and stay in the page's own view. Also the line, in that view, for a service card the other language's guests
// cannot see yet. Excludes which fields have text per language (translation-fields.ts) and saving.
import { Input } from "@/apps/shared/components/ui/input";
import { pick } from "../copy";
import { AutoTextarea, Field } from "../editors/controls";
import type { EditorProps } from "../editors/types";
import { languageName } from "../translations/language-view";
import { TranslateButton } from "../translations/translate-button";
import { cardFields, otherLanguage, sourceText, translatedText, withTranslation } from "../translations/translation-fields";
import type { ProfileModel } from "../profile-model";
import type { Locale } from "../copy";
import type { ListView } from "./list-kinds";

const SHARED: Record<ListView, [en: string, ar: string] | null> = {
  services: ["The photo and the price are the same in both languages.", "الصورة والسعر واحدان في اللغتين."],
  reviews: ["The stars are the same in both languages.", "النجوم واحدة في اللغتين."],
  branches: ["The photo and the links are the same in both languages.", "الصورة والروابط واحدة في اللغتين."],
  faq: null,
};

/** A service with no name in a language is left off that view (profile-language-bound.ts), so the card says so where the
 *  page's own words are written; the other language's boxes say it themselves. */
export function HiddenCardNote({ locale, model, index }: { locale: Locale; model: ProfileModel; index: number }) {
  const other = otherLanguage(model.language);
  const name = cardFields(model, "services", index).find((field) => field.field === "title");
  if (!name || translatedText(model, name, other).trim()) return null;
  return (
    <p role="status" data-testid="card-hidden-note" className="rounded-xl bg-muted px-3 py-2 text-sm">
      {other === "ar"
        ? pick(locale, "Customers reading in Arabic don't see this card. Write its name under العربية to show it.", "العملاء الذين يقرؤون بالعربية لا يرون هذه البطاقة. اكتب اسمها تحت العربية لتظهر لهم.")
        : pick(locale, "Customers reading in English don't see this card. Write its name under English to show it.", "العملاء الذين يقرؤون بالإنجليزية لا يرون هذه البطاقة. اكتب اسمها تحت English لتظهر لهم.")}
    </p>
  );
}

export function CardLanguageFields({ ctx, model, section, index, language, onChange }: EditorProps & { section: ListView; index: number; language: "en" | "ar" }) {
  const { locale } = ctx;
  const t = (en: string, ar: string) => pick(locale, en, ar);
  const fields = cardFields(model, section, index);
  const inWords = (value: "en" | "ar") => (locale === "ar" ? (value === "ar" ? "بالعربية" : "بالإنجليزية") : `in ${languageName(value, locale)}`);
  const own = model.language;
  const shared = SHARED[section];
  // A service with no name in a language is left off that view; an empty box there shows nothing. The other lists show the
  // page's own words until theirs are written (profile-language-bound.ts).
  const empty = fields.filter((field) => sourceText(model, field).trim() && !translatedText(model, field, language).trim());
  const note = section === "services"
    ? (fields.some((field) => field.field === "title" && !translatedText(model, field, language).trim())
      ? t(`Guests reading ${inWords(language)} do not see this card until you write its name.`, `من يقرأ ${inWords(language)} لن يرى هذه البطاقة حتى تكتب اسمها.`)
      : empty.length ? t(`Guests reading ${inWords(language)} see nothing for an empty box.`, `الخانة الفارغة لا تظهر لمن يقرأ ${inWords(language)}.`) : null)
    : empty.length ? t(`Guests reading ${inWords(language)} see the ${languageName(own, locale)} words in an empty box.`,
      `من يقرأ ${inWords(language)} يرى الكلام المكتوب ${inWords(own)} في الخانة الفارغة.`) : null;
  return (
    <div className="grid gap-4">
      {note && <p role="status" className="text-sm text-muted-foreground">{note}</p>}
      {fields.map((field) => {
        const id = `card-${language}-${field.id.replace(/\W/g, "-")}`;
        const value = translatedText(model, field, language);
        const props = {
          id, value, dir: language === "ar" ? "rtl" as const : "ltr" as const, lang: language,
          ...(field.limit ? { maxLength: field.limit } : {}),
          onChange: (event: { currentTarget: HTMLInputElement | HTMLTextAreaElement }) => onChange(withTranslation(model, field, language, event.currentTarget.value)),
        };
        return (
          <Field key={field.id} id={id} label={field.list
            ? t(`Points ${inWords(language)}, one per line`, `النقاط ${inWords(language)}، كل نقطة في سطر`)
            : `${t(field.label[0], field.label[1])} ${inWords(language)}`}
            {...(field.limit ? { counter: { value, max: field.limit } } : {})}>
            {field.long ? <AutoTextarea rows={2} {...props} /> : <Input {...props} className="h-11 text-base" />}
          </Field>
        );
      })}
      {shared && <p className="text-sm text-muted-foreground">{t(...shared)}</p>}
      <TranslateButton section={section} ctx={ctx} model={model} index={index} onChange={onChange} label={t("Suggest the words", "اقتراح الكلمات")} />
    </div>
  );
}

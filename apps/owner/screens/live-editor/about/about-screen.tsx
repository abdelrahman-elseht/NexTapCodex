// Owns "What do you want guests to know about you?" (docs/specs/ui-refactor/PAGE_EDITOR_SCREEN.md): the real About part
// on top, changing while the owner types, a title box and a words box, saved when a box is left and on Done. With nothing
// written the part stays on the picture with a dashed place; guests do not see an empty About. A page guests read in two
// languages has a named place for each, and the picture shows the one being written. Excludes drawing the picture
// (../picture) and choosing the page's language (../look/, `onLanguage`).
import { useEffect, useMemo, useRef, useState } from "react";
import { otherLanguage, type PageLanguage } from "@/workers/phase1-foundation/src/domain/profile-translations";
import { TourButton } from "@/apps/owner/ui";
import { pick } from "../copy";
import type { EditorContext } from "../editors/photo-picker";
import { useCloseWarning } from "../leave-ask";
import { useSaveOnPageLeave } from "../use-save-on-page-leave";
import { PAGE_PARTS } from "../picture/page-parts";
import { PagePicture } from "../picture/page-picture";
import type { PictureCut } from "../picture/picture-html";
import type { ProfileModel } from "../profile-model";
import { TextBox, ValueLine, WordsBox } from "../question-screen/answers";
import { QuestionScreen } from "../question-screen/question-screen";
import { useProfileSave, type ProfileSaving } from "../question-screen/use-profile-save";
import { LanguageSwitch, languageName, pageIn } from "../translations/language-view";
import { guestLanguageOf, translatedText, withTranslation, type TranslatableField } from "../translations/translation-fields";

/** The title guests see when the owner wrote none (site-profile-bands.ts aboutBand). */
export const defaultAboutTitle = (model: Pick<ProfileModel, "language" | "businessName">): string =>
  model.language === "ar" ? `عن ${model.businessName}` : `About ${model.businessName}`;

/** What is stored for the typed title: the usual one is stored as none, so it keeps following the name. */
export const storedTitle = (typed: string, model: Pick<ProfileModel, "language" | "businessName">): string =>
  typed.trim() === defaultAboutTitle(model).trim() ? "" : typed.trim();

type Words = { title: string; body: string };

const field = (spot: string[], name: string): TranslatableField => ({ id: name, spot, field: name, label: [name, name] });
const HEADING = field(["about"], "heading");
const BODY = field(["about"], "body");
const NAME = field([], "businessName");

/** The languages guests can read, the one they see first at the front. */
export function aboutLanguages(model: ProfileModel): PageLanguage[] {
  const first = guestLanguageOf(model);
  return model.languageSwitch ? [first, otherLanguage(first)] : [first];
}

const titleBasis = (model: ProfileModel, language: PageLanguage) =>
  ({ language, businessName: (language === model.language ? "" : translatedText(model, NAME, language)) || model.businessName });

/** What the two boxes show for `language`: the saved words, and the usual title when the owner wrote none. */
export function aboutIn(model: ProfileModel, language: PageLanguage): Words {
  const own = language === model.language;
  const heading = own ? model.about.heading ?? "" : translatedText(model, HEADING, language);
  const body = own ? model.about.body : translatedText(model, BODY, language);
  return { title: heading.trim() || defaultAboutTitle(titleBasis(model, language)), body };
}

/** Writes one language's words: the page's own language in the fields, the other one beside them. */
export function withAboutIn(model: ProfileModel, language: PageLanguage, words: Words): ProfileModel {
  const heading = storedTitle(words.title, titleBasis(model, language));
  const body = words.body.trim();
  if (language === model.language) return { ...model, about: { ...model.about, heading, body } };
  return withTranslation(withTranslation(model, HEADING, language, heading), BODY, language, body);
}

/** Only there so the guest page draws the part while nothing is written. */
const NOTHING_YET = "…";

function emptyPlace(words: string): (doc: Document) => void {
  return (doc) => {
    const body = doc.querySelector(".about-hl");
    if (!body) return;
    const place = doc.createElement("p");
    place.className = "about-hl";
    place.setAttribute("style", "border:2px dashed currentColor;border-radius:12px;padding:48px 12px;text-align:center;opacity:.6;font:400 15px/1.4 system-ui,sans-serif;background:none;margin-bottom:24px");
    place.textContent = words;
    body.replaceWith(place);
  };
}

export function AboutScreen({ ctx, model, saving, trouble, onBack, onSaved, onLanguage }: {
  ctx: EditorContext;
  model: ProfileModel;
  saving: Omit<ProfileSaving, "onSaved">;
  trouble?: React.ReactNode;
  onBack: () => void;
  onSaved: () => void;
  /** Opens "Page language": Arabic, English or both. */
  onLanguage: () => void;
}) {
  const { locale } = ctx;
  const t = (en: string, ar: string) => pick(locale, en, ar);
  const { save, settle, state } = useProfileSave({ ...saving, onSaved });
  const languages = aboutLanguages(model);
  const [chosen, setChosen] = useState<PageLanguage>(languages[0]!);
  const language = languages.includes(chosen) ? chosen : languages[0]!;
  const two = languages.length > 1;
  /** Only what is typed and not yet sent; every other box follows the saved page (another phone, another screen). */
  const [typed, setTyped] = useState<Partial<Record<PageLanguage, Words>>>({});
  const shown = typed[language] ?? aboutIn(model, language);
  const modelRef = useRef(model);
  modelRef.current = model;
  const touched = Object.keys(typed).length > 0;
  const type = (words: Partial<Words>) => setTyped((all) => ({ ...all, [language]: { ...(all[language] ?? aboutIn(modelRef.current, language)), ...words } }));

  // A save the server did not take stays in the page on screen (the draft keeps it), so it is sent again from there. The
  // boxes are no longer "typed": taking the other phone's version must not be written over by them.
  async function saveTyped(): Promise<boolean> {
    if (!touched) return settle(modelRef.current);
    const current = modelRef.current;
    let next = current;
    for (const [written, words] of Object.entries(typed) as Array<[PageLanguage, Words]>) next = withAboutIn(next, written, words);
    setTyped({});
    if (JSON.stringify(next.about) === JSON.stringify(current.about)) return settle(current);
    modelRef.current = next;
    return save(next);
  }
  const leaving = useRef(() => {});
  leaving.current = () => { if (touched) void saveTyped(); };
  // The phone's own Back leaves without the box losing focus first. A save that failed is not sent again from here.
  useEffect(() => () => { leaving.current(); }, []);
  useSaveOnPageLeave(() => leaving.current());
  useCloseWarning(() => touched);

  const empty = !shown.body.trim();
  const hidden = (model.hiddenSections ?? []).includes("about");
  // The picture is the page as guests reading this language get it.
  const drawn = useMemo(() => {
    const page = pageIn(withAboutIn(model, language, { title: shown.title, body: shown.body }), language);
    return {
      ...page,
      about: { ...page.about, body: shown.body.trim() || NOTHING_YET },
      // A hidden part is still shown here, to the owner.
      ...(page.hiddenSections ? { hiddenSections: page.hiddenSections.filter((id) => id !== "about") } : {}),
    };
  }, [model, language, shown.title, shown.body]);
  const placeWords = t("Your words will show here", "كلامك سيظهر هنا");
  const cut = useMemo<PictureCut>(() => ({ target: PAGE_PARTS.about, head: false, ...(empty ? { adjust: emptyPlace(placeWords) } : {}) }), [empty, placeWords]);

  const ar = language === "ar";
  const other = two ? otherLanguage(language) : null;
  const otherEmpty = other !== null && !(typed[other] ?? aboutIn(model, other)).body.trim();
  const named = (value: PageLanguage) => languageName(value, locale);
  const inArabic = (value: PageLanguage) => (value === "ar" ? "بالعربية" : "بالإنجليزية");

  return (
    <QuestionScreen locale={locale} testId="page-about" corner={<TourButton sub="page-about" />} onBack={onBack} save={state} trouble={trouble}
      title={t("What do you want guests to know about you?", "ما الذي تحب أن يعرفه العملاء عنك؟")}
      picture={<PagePicture key={language} businessId={ctx.businessId} pageId={ctx.pageId} locale={locale} model={drawn} cut={cut} testId="about-picture" help="about.picture"
        title={t("Your About part", "جزء «عن المكان» في صفحتك")} maxHeight={two ? "max(130px, 28dvh)" : "max(150px, 34dvh)"} />}
      onDone={async () => { const ok = await saveTyped(); if (ok) onBack(); return ok; }}>
      {hidden && <p role="status" className="text-sm text-muted-foreground">{t("This part is hidden, so guests do not see it now.", "هذا الجزء مخفي، لذلك لا يراه العملاء الآن.")}</p>}
      {two && <div data-help="tour.about.switch"><LanguageSwitch locale={locale} value={language} languages={languages} onChange={(next) => { void saveTyped(); setChosen(next); }} /></div>}
      <TextBox id="about-heading" help="field.about-heading" label={two ? (ar ? t("Title in Arabic", "العنوان بالعربية") : t("Title in English", "العنوان بالإنجليزية")) : t("Title", "العنوان")}
        dir={ar ? "rtl" : "ltr"} lang={language} value={shown.title} enterKeyHint="done"
        onChange={(event) => type({ title: event.target.value })} onBlur={() => void saveTyped()}
        onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur(); }} />
      <WordsBox id="about-body" help="field.about-body" label={two ? (ar ? t("Your words in Arabic", "كلامك بالعربية") : t("Your words in English", "كلامك بالإنجليزية")) : t("Your words", "كلامك")}
        dir={ar ? "rtl" : "ltr"} lang={language} rows={two ? 3 : 5} value={shown.body}
        placeholder={ar ? "مثال: كافيه في الحي. نخبز كل صباح." : "For example: a neighbourhood cafe. We bake every morning."}
        onChange={(event) => type({ body: event.target.value })} onBlur={() => void saveTyped()} />
      {other !== null && (empty || otherEmpty) && (
        <p role="status" className="text-sm text-muted-foreground">
          {empty
            ? t(`Guests reading in ${named(language)} do not see this part until you write it.`, `من يقرأ ${inArabic(language)} لن يرى هذا الجزء حتى تكتبه.`)
            : t(`You have not written it in ${named(other)} yet.`, `لم تكتبه ${inArabic(other)} بعد.`)}
        </p>
      )}
      <ValueLine help="tour.about.language" label={t("Page language", "لغة الصفحة")} value={two ? t("Arabic and English", "العربية والإنجليزية") : t(`${named(language)} only`, `${named(language)} فقط`)}
        onPress={() => { void saveTyped(); onLanguage(); }} />
    </QuestionScreen>
  );
}

// Owns "What do you want guests to know about you?" (docs/specs/ui-refactor/PAGE_EDITOR_SCREEN.md): the real About part
// on top, changing while the owner types, a title box and a words box, saved when a box is left and on Done. With nothing
// written the part stays on the picture with a dashed place; guests do not see an empty About. Excludes drawing the
// picture (../picture) and the second language's words (the old window, `onSecondLanguage`).
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/apps/shared/components/ui/button";
import { pick } from "../copy";
import type { EditorContext } from "../editors/photo-picker";
import { useCloseWarning } from "../leave-ask";
import { PagePicture } from "../picture/page-picture";
import type { PictureCut } from "../picture/picture-html";
import type { ProfileModel } from "../profile-model";
import { TextBox, WordsBox } from "../question-screen/answers";
import { QuestionScreen } from "../question-screen/question-screen";
import { useProfileSave, type ProfileSaving } from "../question-screen/use-profile-save";

/** The title guests see when the owner wrote none (site-profile-bands.ts aboutBand). */
export const defaultAboutTitle = (model: Pick<ProfileModel, "language" | "businessName">): string =>
  model.language === "ar" ? `عن ${model.businessName}` : `About ${model.businessName}`;

/** What is stored for the typed title: the usual one is stored as none, so it keeps following the name. */
export const storedTitle = (typed: string, model: Pick<ProfileModel, "language" | "businessName">): string =>
  typed.trim() === defaultAboutTitle(model).trim() ? "" : typed.trim();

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

export function AboutScreen({ ctx, model, saving, trouble, onBack, onSaved, onSecondLanguage }: {
  ctx: EditorContext;
  model: ProfileModel;
  saving: Omit<ProfileSaving, "onSaved">;
  trouble?: React.ReactNode;
  onBack: () => void;
  onSaved: () => void;
  /** Opens today's window on the page as it is now, which holds the second language's words. */
  onSecondLanguage: (current: ProfileModel) => void;
}) {
  const { locale } = ctx;
  const t = (en: string, ar: string) => pick(locale, en, ar);
  const { save, settle, state } = useProfileSave({ ...saving, onSaved });
  const [title, setTitle] = useState(() => model.about.heading?.trim() || defaultAboutTitle(model));
  const [words, setWords] = useState(model.about.body);
  const [touched, setTouched] = useState(false);
  const modelRef = useRef(model);
  modelRef.current = model;

  // Changed elsewhere (the second language window, another phone's version): the boxes follow what is now saved.
  useEffect(() => {
    if (touched) return;
    setTitle(model.about.heading?.trim() || defaultAboutTitle(model));
    setWords(model.about.body);
  }, [model.about.heading, model.about.body]);

  // A save the server did not take stays in the page on screen (the draft keeps it), so it is sent again from there. The
  // boxes are no longer "typed": taking the other phone's version must not be written over by them.
  async function saveTyped(): Promise<boolean> {
    if (!touched) return settle(modelRef.current);
    const current = modelRef.current;
    const about = { ...current.about, heading: storedTitle(title, current), body: words.trim() };
    setTouched(false);
    if (about.heading === (current.about.heading ?? "") && about.body === current.about.body) return settle(current);
    const next = { ...current, about };
    modelRef.current = next;
    return save(next);
  }
  const leaving = useRef(() => {});
  leaving.current = () => { if (touched) void saveTyped(); };
  // The phone's own Back leaves without the box losing focus first. A save that failed is not sent again from here.
  useEffect(() => () => { leaving.current(); }, []);
  useCloseWarning(() => touched);

  const empty = !words.trim();
  const hidden = (model.hiddenSections ?? []).includes("about");
  const drawn = useMemo(() => ({
    ...model, about: { ...model.about, heading: storedTitle(title, model), body: words.trim() || NOTHING_YET },
    // A hidden part is still shown here, to the owner.
    ...(model.hiddenSections ? { hiddenSections: model.hiddenSections.filter((id) => id !== "about") } : {}),
  }), [model, title, words]);
  const placeWords = t("Your words will show here", "كلامك سيظهر هنا");
  const cut = useMemo<PictureCut>(() => ({ target: "section:has(.about-hl)", head: false, ...(empty ? { adjust: emptyPlace(placeWords) } : {}) }), [empty, placeWords]);

  return (
    <QuestionScreen locale={locale} testId="page-about" onBack={onBack} save={state} trouble={trouble}
      title={t("What do you want guests to know about you?", "ما الذي تحب أن يعرفه العملاء عنك؟")}
      picture={<PagePicture businessId={ctx.businessId} pageId={ctx.pageId} locale={locale} model={drawn} cut={cut} testId="about-picture" help="about.picture"
        title={t("Your About part", "جزء «عن المكان» في صفحتك")} maxHeight="max(150px, 34dvh)" />}
      onDone={async () => { const ok = await saveTyped(); if (ok) onBack(); return ok; }}>
      {hidden && <p role="status" className="text-sm text-muted-foreground">{t("This part is hidden, so guests do not see it now.", "هذا الجزء مخفي، لذلك لا يراه العملاء الآن.")}</p>}
      <TextBox id="about-heading" help="field.about-heading" label={t("Title", "العنوان")} value={title} enterKeyHint="done"
        onChange={(event) => { setTitle(event.target.value); setTouched(true); }} onBlur={() => void saveTyped()}
        onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur(); }} />
      <WordsBox id="about-body" help="field.about-body" label={t("Your words", "كلامك")} rows={5} value={words}
        placeholder={t("For example: a neighbourhood cafe. We bake every morning.", "مثال: كافيه في الحي. نخبز كل صباح.")}
        onChange={(event) => { setWords(event.target.value); setTouched(true); }} onBlur={() => void saveTyped()} />
      {model.languageSwitch && (
        <Button type="button" variant="outline" className="min-h-11" onClick={() => { void saveTyped(); onSecondLanguage(modelRef.current); }}>
          {model.language === "ar" ? t("English text for About", "النص الإنجليزي لهذا الجزء") : t("Arabic text for About", "النص العربي لهذا الجزء")}
        </Button>
      )}
    </QuestionScreen>
  );
}

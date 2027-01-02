// The About part of the "place" screen: the real part of the page with a pencil, and the window that changes its title
// and words, in each language guests read. Saved as it is typed. The words and rules are
// the page editor's About screen's (live-editor/about/); the voice screen may already have written them.
import { useMemo, useState } from "react";
import { Pencil } from "lucide-react";
import type { PageLanguage } from "@/workers/phase1-foundation/src/domain/profile-translations";
import { Button } from "@/apps/shared/components/ui/button";
import { aboutIn, aboutLanguages, withAboutIn } from "@/apps/owner/screens/live-editor/about/about-screen";
import { pick } from "@/apps/owner/screens/live-editor/copy";
import type { ProfileModel } from "@/apps/owner/screens/live-editor/profile-model";
import { TextBox, WordsBox } from "@/apps/owner/screens/live-editor/question-screen/answers";
import { LanguageSwitch } from "@/apps/owner/screens/live-editor/translations/language-view";
import { useSetup } from "../step";
import { PAGE_PARTS } from "@/apps/owner/screens/live-editor/picture/page-parts";
import { isolate, PartPicture, usePageDrawing } from "./part-picture";
import { SetupSheet } from "./setup-sheet";

/** The About part cut out of the drawn page. Its words light up as a guest scrolls; here they are all lit. */
function aboutPart(doc: Document): HTMLElement | null {
  const part = isolate(doc, PAGE_PARTS.about);
  if (!part) return null;
  part.style.setProperty("height", "auto", "important");
  part.style.setProperty("min-height", "0", "important");
  part.style.setProperty("padding-bottom", "18px", "important");
  const lit = doc.createElement("style");
  // lit, and narrower than the page's 358px so the pencil over the top corner covers no word
  lit.textContent = ".about-hl{width:auto!important;max-width:296px}.about-hl span{background-size:100% 100%!important}";
  doc.head.appendChild(lit);
  return part;
}

type Words = { title: string; body: string };

/** The language the About picture is drawn in: the setup's own when guests can read it and it has words, else one that
 *  has words. A page drawn in a language without them has no About part to show. */
export function aboutShownIn(model: ProfileModel, locale: PageLanguage): PageLanguage {
  const languages = aboutLanguages(model);
  const written = languages.filter((value) => aboutIn(model, value).body.trim());
  return written.includes(locale) ? locale : written[0] ?? languages[0]!;
}

export function PlaceAbout() {
  const { businessId, pageId, locale, model, update } = useSetup();
  const t = (en: string, ar: string) => pick(locale, en, ar);
  const [open, setOpen] = useState(false);
  const languages = aboutLanguages(model);
  const [chosen, setChosen] = useState<PageLanguage | null>(null);
  // the window opens on the language this screen is in, when guests read it
  const language = chosen && languages.includes(chosen) ? chosen : languages.includes(locale) ? locale : languages[0]!;
  // What is in the boxes, as typed; the page takes every letter at once (it drops spaces at the ends), so closing the
  // browser loses nothing. The draft keeps the browser's copy and sends it as for any other change.
  const [typed, setTyped] = useState<Partial<Record<PageLanguage, Words>>>({});
  const shown = typed[language] ?? aboutIn(model, language);
  function type(change: Partial<Words>) {
    const words = { ...shown, ...change };
    setTyped((all) => ({ ...all, [language]: words }));
    update((current) => withAboutIn(current, language, words));
  }
  function close() { setTyped({}); setOpen(false); }

  const written = languages.some((value) => aboutIn(model, value).body.trim());
  // a part the owner hid on the checkpoint is still shown to them here
  // only the About part is shown, so the other lists are left out and adding a photo or a review does not draw it again
  const drawn = useMemo<ProfileModel>(() => ({ ...model, gallery: [], testimonials: [], hiddenSections: (model.hiddenSections ?? []).filter((id) => id !== "about") }), [model]);
  const shownIn = aboutShownIn(model, locale);
  const { html, failed } = usePageDrawing({ model: drawn, businessId, pageId, viewer: shownIn });
  const inPicture = written && !failed;
  const own = aboutIn(model, shownIn);
  const ar = language === "ar";

  return (
    <>
      {written ? (
        <div className="relative" dir={shownIn === "ar" ? "rtl" : "ltr"} data-about>
          {inPicture ? (
            <div className="max-h-[36svh] overflow-hidden rounded-2xl">
              <PartPicture html={html} prepare={aboutPart} ratio={0.7} label={t("Your About part", "جزء «عن المكان» في صفحتك")} />
            </div>
          ) : (
            <div className="grid gap-1 rounded-2xl bg-muted p-4 pe-16">
              <p dir="auto" className="font-semibold">{own.title}</p>
              <p dir="auto" className="line-clamp-6 text-sm whitespace-pre-line">{own.body}</p>
            </div>
          )}
          <Button type="button" variant="outline" size="touch-icon" data-about-edit data-help="tour.setup.place.about" aria-label={t("Change the words about your place", "عدّل الكلام عن مكانك")}
            className="absolute end-3 top-3 bg-background" onClick={() => setOpen(true)}><Pencil aria-hidden="true" /></Button>
        </div>
      ) : (
        <button type="button" data-about-edit data-help="tour.setup.place.about" onClick={() => setOpen(true)}
          className="grid min-h-28 justify-items-center content-center gap-2 rounded-2xl border-2 border-dashed border-input px-4 text-center text-base font-semibold outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
          <Pencil aria-hidden="true" className="size-5" />
          {t("Write a few words about your place", "اكتب كلمات قليلة عن مكانك")}
        </button>
      )}
      <SetupSheet open={open} locale={locale} title={t("About your place", "عن مكانك")} onClose={close}>
        {languages.length > 1 && <LanguageSwitch locale={locale} value={language} languages={languages} onChange={setChosen} />}
        {!languages.includes(locale) && (
          <p className="text-sm text-muted-foreground">{language === "en" ? t("Guests read your page in English.", "يقرأ العملاء صفحتك بالإنجليزية.") : t("Guests read your page in Arabic.", "يقرأ العملاء صفحتك بالعربية.")}</p>
        )}
        <TextBox id="setup-about-title" label={t("Title", "العنوان")} dir={languages.length > 1 ? (ar ? "rtl" : "ltr") : "auto"} lang={language} value={shown.title} enterKeyHint="done"
          onChange={(event) => type({ title: event.target.value })} />
        <WordsBox id="setup-about-body" label={t("Your words", "كلامك")} dir={languages.length > 1 ? (ar ? "rtl" : "ltr") : "auto"} lang={language} rows={5} value={shown.body}
          placeholder={ar ? "مثال: مقهى في الحي. نخبز كل صباح." : "For example: a neighbourhood café. We bake every morning."}
          onChange={(event) => type({ body: event.target.value })} />
        <Button type="button" size="touch" className="h-[52px] rounded-xl text-base font-semibold" onClick={close}>{t("Done", "تم")}</Button>
      </SetupSheet>
    </>
  );
}

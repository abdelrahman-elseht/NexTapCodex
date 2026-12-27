// "Today's news" from the checkpoint: the page's own news bar and one box for it, in each language guests read. Guests see
// it once the page is published. A news with an end stays in the app (Your page > Today's news): it needs a live page.
// Excludes drawing the picture and how the news is stored (live-editor/news/standing.ts).
import { useMemo, useState } from "react";
import type { PageLanguage } from "@/workers/phase1-foundation/src/domain/profile-translations";
import { Button } from "@/apps/shared/components/ui/button";
import { pick } from "@/apps/owner/screens/live-editor/copy";
import { standingIn, withStanding } from "@/apps/owner/screens/live-editor/news/standing";
import { PagePicture } from "@/apps/owner/screens/live-editor/picture/page-picture";
import type { PictureCut } from "@/apps/owner/screens/live-editor/picture/picture-html";
import { WordsBox } from "@/apps/owner/screens/live-editor/question-screen/answers";
import { languagesShown, pageIn } from "@/apps/owner/screens/live-editor/translations/language-view";
import { useSetup } from "../step";
import { SetupSheet } from "./setup-sheet";

const CUT: PictureCut = { target: ".update .tape", head: false };

export function ReadyNews({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { locale } = useSetup();
  return (
    <SetupSheet open={open} locale={locale} title={pick(locale, "What is new today?", "ما الجديد اليوم؟")} onClose={onClose}>
      <News onClose={onClose} />
    </SetupSheet>
  );
}

function News({ onClose }: { onClose: () => void }) {
  const { businessId, pageId, locale, model, update } = useSetup();
  const t = (en: string, ar: string) => pick(locale, en, ar);
  const languages = languagesShown(model);
  const first = languages.includes(locale) ? locale : languages[0]!;
  const ordered = [first, ...languages.filter((language) => language !== first)];
  const [pictured, setPictured] = useState<PageLanguage>(first);
  const text = standingIn(model, pictured).trim();
  const drawn = useMemo(() => {
    const page = pageIn(model, pictured);
    return { ...page, hiddenSections: (page.hiddenSections ?? []).filter((id) => id !== "update") };
  }, [model, pictured]);
  const label = (language: PageLanguage) => (languages.length === 1 ? t("Your news", "خبرك")
    : language === "ar" ? t("Your news in Arabic", "خبرك بالعربية") : t("Your news in English", "خبرك بالإنجليزية"));

  return (
    <>
      {text && (
        <PagePicture key={pictured} businessId={businessId} pageId={pageId} locale={locale} model={drawn} cut={CUT} testId="setup-news-picture" help="news.picture"
          title={t("The news bar on your page", "شريط الأخبار في صفحتك")} maxHeight="max(110px, 20dvh)" />
      )}
      {ordered.map((language) => (
        <WordsBox key={language} id={`setup-news-${language}`} label={label(language)} dir={language === "ar" ? "rtl" : "ltr"} lang={language} rows={2} className="min-h-16" maxLength={500}
          value={standingIn(model, language)} onFocus={() => setPictured(language)}
          placeholder={language === "ar" ? "مثال: المخبوزات الطازجة جاهزة الساعة 7:30 ص." : "For example: Fresh pastries are out at 7:30 AM."}
          onChange={(event) => { const message = event.target.value; update((current) => withStanding(current, language, message)); }} />
      ))}
      <p className="text-sm text-muted-foreground">{t("Guests see it after you publish, until you remove it.", "يراه العملاء بعد النشر، إلى أن تحذفه.")}</p>
      <Button type="button" size="touch" className="h-[52px] rounded-xl text-base font-semibold" onClick={onClose}>{t("Done", "تم")}</Button>
    </>
  );
}

// Owns "Language": the page on top, Arabic, English or both and which comes first, and the parts that have no text in the
// other language yet, each with the window that writes them. A choice saves by itself. Excludes the choice's own control
// (editors/guest-language.tsx) and the writing window (translations/translate-panel.tsx).
import { lazy, Suspense, useRef, useState } from "react";
import type { PreviewRect } from "../bridge-messages";
import { TourButton } from "@/apps/owner/ui";
import { pick, type Locale } from "../copy";
import { GuestLanguageField } from "../editors/guest-language";
import { MorphDialog } from "../morph-dialog";
import { PagePicture } from "../picture/page-picture";
import { TOP_CUT } from "../picture/picture-html";
import type { ProfileModel } from "../profile-model";
import { TRANSLATE_TOUR } from "../translations/translate-button";
import { missingCount, otherLanguage, secondTextShown, translatableFields } from "../translations/translation-fields";
import { ChoiceRow, Footer, LookFrame, RowList, type LookProps } from "./frame";
import { changedParts, restoreParts } from "./use-saved-change";

const TranslatePanel = lazy(() => import("../translations/translate-panel"));

type Part = { section: string; index: number | null; name: string; missing: number };

/** The parts guests can see that have text in the page's language and none in the other one. */
export function missingParts(model: ProfileModel, locale: Locale): Part[] {
  const other = otherLanguage(model.language);
  const hidden = new Set(model.hiddenSections ?? []);
  const t = (en: string, ar: string) => pick(locale, en, ar);
  const cards = (section: string, list: ReadonlyArray<object> | undefined, field: string, name: (number: number) => string) =>
    (list ?? []).map((card, index) => ({ section, index, name: String((card as Record<string, unknown>)[field] ?? "").trim() || name(index + 1) }));
  const parts: Array<Omit<Part, "missing">> = [
    { section: "profile-hero", index: null, name: t("Name and location", "الاسم والموقع") },
    { section: "update", index: null, name: t("Today's news", "خبر اليوم") },
    { section: "about", index: null, name: t("About", "نبذة") },
    ...cards("services", model.services, "title", (number) => t(`Service ${number}`, `الخدمة ${number}`)),
    ...cards("reviews", model.testimonials, "author", (number) => t(`Review ${number}`, `التقييم ${number}`)),
    ...cards("branches", model.branches, "name", (number) => t(`Branch ${number}`, `الفرع ${number}`)),
    ...cards("faq", model.faqs, "question", (number) => t(`Question ${number}`, `السؤال ${number}`)),
    { section: "payment-options", index: null, name: t("Payment note", "ملاحظة الدفع") },
    { section: "page-labels", index: null, name: t("Words on your page", "الكلمات على صفحتك") },
    { section: "visitor-messages", index: null, name: t("WhatsApp messages", "رسائل واتساب") },
  ];
  return parts.filter((part) => !hidden.has(part.section as never))
    .map((part) => ({ ...part, missing: missingCount(model, translatableFields(model, part.section, part.index), other) }))
    .filter((part) => part.missing > 0);
}

export function LanguageScreen(props: LookProps & { onSee: () => void; onProducts?: (() => void) | undefined }) {
  const { ctx, model, saved } = props;
  const locale = ctx.locale;
  const t = (en: string, ar: string) => pick(locale, en, ar);
  const [open, setOpen] = useState<{ part: Part; origin: PreviewRect | null; shown: boolean; working: ProfileModel } | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const other = otherLanguage(model.language);
  const otherName = other === "ar" ? t("Arabic", "العربية") : t("English", "الإنجليزية");
  const parts = secondTextShown(model) ? missingParts(model, locale) : [];

  /** What was written in the window is saved as it closes, over the page as it is then. */
  function close() {
    if (!open?.shown) return;
    const written = changedParts(open.working, model);
    // `written` holds what `model` has where the window differs: put the window's values there instead.
    const values = written.map(([key]) => [key, (open.working as unknown as Record<string, unknown>)[key]] as [string, unknown]);
    if (values.length) void saved.save("language", restoreParts(values));
    setOpen({ ...open, shown: false });
  }

  return (
    <LookFrame locale={locale} title={t("Language", "اللغة")} testId="page-language" tour={<TourButton sub="page-language" />} onBack={props.onBack}
      footer={<Footer props={props} label={t("See my page", "عرض صفحتي")} onPress={props.onSee} help="tour.look.see" />}>
      <PagePicture businessId={ctx.businessId} pageId={ctx.pageId} locale={locale} model={model} cut={TOP_CUT} testId="look-picture" help="list.picture"
        title={t("Your page as guests see it", "صفحتك كما يراها العملاء")} maxHeight="30dvh" />
      <div data-help="editor.fields">
        <GuestLanguageField ctx={ctx} model={model} note={false} onChange={(next) => void saved.save("language", (page) => ({ ...page, languageSwitch: next.languageSwitch, guestLanguage: next.guestLanguage }) as ProfileModel)} />
      </div>
      {parts.length > 0 && (
        <section className="grid gap-1" aria-labelledby="missing-texts" data-help="look.missing">
          <h2 id="missing-texts" className="text-sm font-semibold">{t(`Not written in ${otherName} yet`, `لم يُكتب ب${otherName} بعد`)}</h2>
          <RowList>
            {parts.map((part) => (
              <ChoiceRow key={`${part.section}-${part.index}`} help="tour.language.missing" title={<span dir="auto" className="block truncate text-start rtl:text-right">{part.name}</span>}
                value={t(`${part.missing} to write`, `${part.missing} لم يُكتب`)}
                onPress={() => {
                  opener.current = document.activeElement as HTMLElement | null;
                  const box = opener.current?.getBoundingClientRect();
                  setOpen({ part, origin: box ? { x: box.left, y: box.top, width: box.width, height: box.height } : null, shown: true, working: model });
                }} />
            ))}
          </RowList>
        </section>
      )}
      {secondTextShown(model) && props.onProducts && (
        <RowList>
          <ChoiceRow help="tour.language.menu" title={t("Menu names", "أسماء المنيو")} value={t(`Written in ${otherName} in Products`, `تُكتب ب${otherName} من المنتجات`)} onPress={props.onProducts} />
        </RowList>
      )}
      {open && (
        <MorphDialog open={open.shown} origin={open.origin} tour={TRANSLATE_TOUR} title={open.part.name} locale={locale} onRequestClose={close}
          onClosed={() => { setOpen(null); opener.current?.focus(); }}>
          <Suspense fallback={<div className="min-h-40 flex-1" />}>
            <TranslatePanel section={open.part.section} ctx={ctx} model={open.working} index={open.part.index}
              onChange={(working) => setOpen((current) => (current ? { ...current, working } : current))} onDone={close} />
          </Suspense>
        </MorphDialog>
      )}
    </LookFrame>
  );
}

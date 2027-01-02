// Owns "Page style and words": the page on top and its five rows, Page style, Language, Words on your page, WhatsApp
// messages and Time zone, with "See my page". Excludes the screen each row opens.
import { siteTemplate } from "@/workers/phase1-foundation/src/domain/site-templates";
import { TourButton } from "@/apps/owner/ui";
import { pick, type Locale } from "../copy";
import { timezoneOf } from "../editors/hours-model";
import { guestLanguageMode } from "../editors/guest-language";
import { PagePicture } from "../picture/page-picture";
import { TOP_CUT } from "../picture/picture-html";
import type { PageView } from "../home/page-view";
import type { ProfileModel } from "../profile-model";
import { guestLanguageOf } from "../translations/translation-fields";
import { ChoiceRow, Footer, LookFrame, RowList, type LookProps } from "./frame";
import type { StyleChoice } from "./use-style-choice";
import { cityName } from "./zones";

export function languageValue(model: ProfileModel, locale: Locale): string {
  const names = { ar: pick(locale, "Arabic", "العربية"), en: pick(locale, "English", "الإنجليزية") };
  const mode = guestLanguageMode(model);
  if (mode !== "both") return pick(locale, `${names[mode]} only`, `${names[mode]} فقط`);
  const first = guestLanguageOf(model);
  return pick(locale, `Arabic and English, ${names[first]} first`, `العربية والإنجليزية، ${names[first]} أولًا`);
}

export function styleValue(choice: StyleChoice, locale: Locale): string | undefined {
  if (!choice.options) return undefined;
  if (choice.options.canChooseTemplate) return pick(locale, "Not chosen yet", "لم يُختر بعد");
  return siteTemplate(choice.options.brand.siteTemplateId ?? "classic").nameEn;
}

export function LookHome(props: LookProps & { choice: StyleChoice; onView: (view: PageView) => void }) {
  const { ctx, model, onView } = props;
  const locale = ctx.locale;
  const t = (en: string, ar: string) => pick(locale, en, ar);
  const style = styleValue(props.choice, locale);
  return (
    <LookFrame locale={locale} title={t("Page style and words", "شكل الصفحة والكلام")} testId="page-look" tour={<TourButton sub="page-look" />} onBack={props.onBack}
      footer={<Footer props={props} label={t("See my page", "عرض صفحتي")} onPress={() => onView("see")} />}>
      <PagePicture businessId={ctx.businessId} pageId={ctx.pageId} locale={locale} model={model} cut={TOP_CUT} testId="look-picture" help="list.picture"
        title={t("Your page as guests see it", "صفحتك كما يراها العملاء")} maxHeight="30dvh" />
      <RowList>
        <ChoiceRow help="part.style" title={t("Page style", "شكل الصفحة")} value={style && <bdi>{style}</bdi>} onPress={() => onView("style")} />
        <ChoiceRow help="look.language" title={t("Language", "اللغة")} value={languageValue(model, locale)} onPress={() => onView("language")} />
        <ChoiceRow help="pages.labels" title={t("Words on your page", "الكلمات على صفحتك")} value={t("Buttons, titles, menu and cart", "الأزرار والعناوين والمنيو والسلة")} onPress={() => onView("words")} />
        <ChoiceRow help="pages.messages" title={t("WhatsApp messages", "رسائل واتساب")} value={t("Card button and order", "زر البطاقة والطلب")} onPress={() => onView("messages")} />
        <ChoiceRow help="part.timezone" title={t("Time zone", "المنطقة الزمنية")} value={cityName(timezoneOf(model), locale)} onPress={() => onView("zone")} />
      </RowList>
    </LookFrame>
  );
}

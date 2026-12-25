// Owns the Pages route's first screen, "What do you want to change?", and the lists behind its rows. Every part of the
// page has one row here or in a list; a row opens that part's own window, and nothing here saves anything.
// Excludes the windows (../editors), the page itself (the preview views) and publishing (publish-bar.tsx).
import type { ReactNode } from "react";
import { ChevronLeft, ChevronRight, Clock, Eye, Image as ImageIcon, List, Megaphone, Palette, Phone } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { ShowPage } from "@/apps/owner/ui";
import { lockedTier, usePlanFeatures } from "@/apps/owner/plan-features";
import type { Anchor } from "../../../help/anchors";
import { pick, type Locale } from "../copy";
import { listTitle, sectionTitle } from "../editors/section-editor";
import { hoursSummary } from "../editors/hours-days";
import { timezoneOf } from "../editors/hours-model";
import { imageUrl, type EditorContext } from "../editors/photo-picker";
import type { ProfileModel } from "../profile-model";
import type { PageView } from "./page-view";
import { cardCount, firstWords, isHidden, linkCount, newsValue, phoneValue, photoCount } from "./part-values";

type RowProps = {
  help: Anchor;
  title: string;
  value?: string | undefined;
  /** A small word after the title: "Example", "Hidden". */
  mark?: string | undefined;
  onPress: () => void;
  icon?: ReactNode;
  image?: string | undefined;
};

/** One large row of the first screen: its picture, its name, what it holds now. */
function BigRow({ help, title, value, mark, onPress, icon, image }: RowProps) {
  return (
    <button type="button" data-help={help} onClick={onPress} className="flex min-h-[4.5rem] w-full items-center gap-3 rounded-2xl bg-muted p-3 text-start outline-none transition-transform focus-visible:ring-3 focus-visible:ring-ring/50 active:scale-[0.98] motion-reduce:transition-none">
      <span aria-hidden="true" className="flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-background [&>svg]:size-5">
        {image ? <img src={image} alt="" className="size-full object-cover" /> : icon}
      </span>
      <span className="grid min-w-0 flex-1">
        <span className="flex items-baseline gap-2 text-base font-semibold">{title}{mark && <span className="text-xs font-normal text-muted-foreground">{mark}</span>}</span>
        {value && <span className="truncate text-sm text-muted-foreground"><bdi>{value}</bdi></span>}
      </span>
      <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-muted-foreground rtl:-scale-x-100" />
    </button>
  );
}

/** A plain row, for everything that is not one of the four everyday jobs. */
function Row({ help, title, value, mark, onPress, icon }: RowProps) {
  return (
    <li>
      <button type="button" data-help={help} onClick={onPress} className="flex min-h-14 w-full items-center gap-3 rounded-xl px-2 py-2 text-start outline-none focus-visible:ring-3 focus-visible:ring-ring/50 active:bg-muted">
        {icon && <span aria-hidden="true" className="flex size-6 shrink-0 items-center justify-center text-muted-foreground [&>svg]:size-5">{icon}</span>}
        <span className="grid min-w-0 flex-1">
          <span className="flex items-baseline gap-2 text-sm font-medium">{title}{mark && <span className="text-xs font-normal text-muted-foreground">{mark}</span>}</span>
          {value && <span className="truncate text-xs text-muted-foreground"><bdi>{value}</bdi></span>}
        </span>
        <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground rtl:-scale-x-100" />
      </button>
    </li>
  );
}

type PartOf = (section: string, value?: string, title?: string, marked?: string) => Omit<RowProps, "help" | "icon" | "image">;

const Group = ({ title, children }: { title?: string; children: ReactNode }) => (
  <section className="grid gap-1" aria-label={title}>
    {title && <h2 className="px-2 text-xs font-medium text-muted-foreground">{title}</h2>}
    <ul className="grid divide-y">{children}</ul>
  </section>
);

export type PageHomeProps = {
  businessId: string;
  locale: Locale;
  view: PageView;
  model: ProfileModel;
  ctx: EditorContext;
  /** Parts that show example content, which customers do not see. */
  samples: ReadonlySet<string>;
  /** The page style has not been chosen yet. */
  styleWaiting: boolean;
  onView: (view: PageView) => void;
  onOpen: (section: string) => void;
  onToggleLocale: () => void;
  onProducts?: (() => void) | undefined;
};

export function PageHome(props: PageHomeProps) {
  const { locale, view, model, ctx, samples, onView, onOpen } = props;
  const t = (en: string, ar: string) => pick(locale, en, ar);
  const example = (section: string) => (samples.has(section) ? t("Example", "مثال") : undefined);
  const mark = (section: string) => (isHidden(model, section) ? t("Hidden", "مخفي") : example(section));
  /** What a list row for one section's window shows and does. */
  const part: PartOf = (section, value, title = listTitle(section, locale), marked = section) =>
    ({ title, value, mark: mark(marked), onPress: () => onOpen(section) });

  if (view === "home") {
    const photo = model.gallery[0] ?? model.cover;
    return (
      <div className="mx-auto grid w-full max-w-[430px] gap-4 px-4 pt-3 pb-6" data-testid="page-home">
        <header className="flex items-center justify-between gap-3">
          <p dir="auto" className="min-w-0 truncate text-sm font-semibold">{model.businessName || t("Your page", "صفحتك")}</p>
          <Button type="button" variant="ghost" className="min-h-11 shrink-0 px-2" lang={locale === "en" ? "ar" : "en"} onClick={props.onToggleLocale}>
            {locale === "en" ? "العربية" : "English"}
          </Button>
        </header>
        <h1 className="text-2xl leading-tight font-bold tracking-tight">{t("What do you want to change?", "ماذا تريد أن تغيّر؟")}</h1>
        {props.styleWaiting && (
          <BigRow help="part.style" title={t("Choose your page style", "اختر شكل صفحتك")} value={t("You choose it once", "تختاره مرة واحدة")} icon={<Palette />} onPress={() => onView("edit")} />
        )}
        <div className="grid gap-2">
          <BigRow help="part.update" title={t("Today's news", "خبر اليوم")} value={newsValue(model, locale)} mark={mark("update")} icon={<Megaphone />} onPress={() => onOpen("update")} />
          <BigRow help="part.opening-hours" title={t("Opening hours", "ساعات العمل")} value={hoursSummary(model, locale)} mark={mark("opening-hours")} icon={<Clock />} onPress={() => onOpen("opening-hours")} />
          <BigRow help="part.photos" title={t("Photos", "الصور")} value={photoCount(model.gallery.length, locale)} mark={example("gallery")} icon={<ImageIcon />}
            image={photo.src || photo.mediaAssetId ? imageUrl(ctx, photo) : undefined} onPress={() => onView("photos")} />
          <BigRow help="part.contact" title={t("Phone and links", "الهاتف والروابط")} value={phoneValue(model, locale)} icon={<Phone />} onPress={() => onView("contact")} />
        </div>
        <ul className="grid divide-y">
          <Row help="part.more" title={t("Everything else", "كل الباقي")} icon={<List />} onPress={() => onView("more")} />
          <Row help="part.see" title={t("See my page", "عرض صفحتي")} icon={<Eye />} onPress={() => onView("see")} />
        </ul>
        <div className="px-2"><ShowPage /></div>
      </div>
    );
  }

  const title = view === "contact" ? t("Phone and links", "الهاتف والروابط") : view === "photos" ? t("Photos", "الصور") : t("Everything else", "كل الباقي");
  return (
    <div className="mx-auto grid w-full max-w-[430px] gap-4 px-3 pt-2 pb-6" data-testid={`page-${view}`}>
      <header className="flex items-center gap-1">
        <Button type="button" variant="ghost" size="touch-icon" data-help="part.back" aria-label={t("Back", "رجوع")} onClick={() => onView("home")}>
          <ChevronLeft aria-hidden="true" className="rtl:-scale-x-100" />
        </Button>
        <h1 className="text-lg font-semibold tracking-tight">{title}</h1>
      </header>
      {view === "contact" && (
        <Group>
          <Row help="part.contact-actions" {...part("contact-actions", phoneValue(model, locale), t("Call, WhatsApp, directions, reviews", "الاتصال وواتساب والاتجاهات والتقييم"))} />
          <Row help="part.social-links" {...part("social-links", linkCount(model.socialLinks.length, locale))} />
        </Group>
      )}
      {view === "photos" && (
        <Group>
          <Row help="part.gallery" {...part("gallery", photoCount(model.gallery.length, locale))} />
          <Row help="part.profile-hero" {...part("profile-hero", undefined, t("Cover photo and logo", "صورة الغلاف والشعار"))} onPress={() => onView("identity")} />
        </Group>
      )}
      {view === "more" && <Everything {...props} part={part} />}
    </div>
  );
}

function Everything({ businessId, locale, model, samples, onView, onOpen, onProducts, part }: PageHomeProps & { part: PartOf }) {
  const t = (en: string, ar: string) => pick(locale, en, ar);
  const plan = usePlanFeatures(businessId);
  const has = (feature: "cart" | "catalog" | "offers") => lockedTier(plan, feature) === null;
  const modeNames = { onsite: t("In the café", "في المكان"), pickup: t("Pickup", "استلام"), delivery: t("Delivery", "توصيل") };
  return (
    <>
      <Group title={t("Your page", "صفحتك")}>
        <Row help="part.profile-hero" {...part("profile-hero", model.businessName, t("Name, logo and cover", "الاسم والشعار والغلاف"))} onPress={() => onView("identity")} />
        <Row help="part.add-contact" {...part("add-contact", undefined, t("Saved contact", "جهة الاتصال المحفوظة"))} />
        <Row help="part.about" {...part("about", firstWords(model.about.body, locale, ["Not written yet", "لم تُكتب بعد"]), sectionTitle("about", locale, false))} />
        <Row help="part.services" {...part("services", cardCount(samples.has("services") ? 0 : model.services.length, locale))} />
        <Row help="part.reviews" {...part("reviews", cardCount(samples.has("reviews") ? 0 : model.testimonials.length, locale))} />
        <Row help="part.branches" {...part("branches", cardCount(samples.has("branches") ? 0 : model.branches.length, locale), t("Locations", "الفروع"))} />
        <Row help="part.faq" {...part("faq", cardCount(samples.has("faq") ? 0 : model.faqs.length, locale), t("Questions", "الأسئلة"))} />
        <Row help="part.payment-options" {...part("payment-options", undefined, sectionTitle("payment-options", locale, false))} />
        <Row help="part.profile-footer" {...part("profile-footer", undefined, t("Bottom of your page", "أسفل صفحتك"))} />
        <Row help="part.wifi" {...part("wifi", undefined, sectionTitle("wifi", locale, false))} />
      </Group>
      {has("catalog") && (
        <Group title={t("Menu and offers", "المنيو والعروض")}>
          {onProducts && <Row help="part.catalog-products" title={t("Products", "المنتجات")} value={t("Prices, categories and sold out", "الأسعار والفئات وما نفد")} onPress={onProducts} />}
          {has("offers") && <Row help="part.catalog-offers" {...part("catalog-offers", undefined, t("Top picks and offers", "الأكثر طلبًا والعروض"), "top-picks")} />}
          <Row help="part.catalog-import" {...part("catalog-import", t("From a photo or a file", "من صورة أو ملف"), t("Import a menu", "استيراد منيو"))} />
        </Group>
      )}
      {has("cart") && (
        <Group title={t("Ordering", "الطلب")}>
          <Row help="part.order-modes" {...part("order-modes", (model.orderModes ?? []).map((mode) => modeNames[mode]).join(t(", ", "، ")) || undefined, sectionTitle("order-modes", locale, false))} />
          <Row help="part.order-charges" {...part("order-charges", undefined, sectionTitle("order-charges", locale, false))} />
        </Group>
      )}
      <Group title={t("Page style and words", "شكل الصفحة والكلام")}>
        <Row help="part.style" title={t("Page style", "شكل الصفحة")} onPress={() => onView("edit")} />
        <Row help="pages.labels" title={sectionTitle("page-labels", locale, false)} onPress={() => onOpen("page-labels")} />
        <Row help="pages.messages" title={sectionTitle("visitor-messages", locale, false)} onPress={() => onOpen("visitor-messages")} />
        <Row help="part.timezone" title={t("Time zone", "المنطقة الزمنية")} value={timezoneOf(model).replace(/_/g, " ")} onPress={() => onOpen("opening-hours")} />
      </Group>
      <Group>
        <Row help="part.move" title={t("Move, hide or edit on the page", "حرّك أو أخفِ أو عدّل من الصفحة")} value={t("Your page, tap a part to change it", "صفحتك، دوس على أي جزء لتغييره")} onPress={() => onView("edit")} />
      </Group>
    </>
  );
}

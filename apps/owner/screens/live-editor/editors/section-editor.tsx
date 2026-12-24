// Owns the mapping from a bridge section id to its editor body and dialog title.
// Excludes footer actions (editor-footer.tsx) and list overviews (list-overview.tsx); unknown ids get a plain message.
import { pick, type Locale } from "../copy";
import { AboutEditor } from "./about-editor";
import { BranchEditor } from "./branch-editor";
import { CardItemEditor } from "./card-item-editor";
import { ContactEditor } from "./contact-editor";
import { FaqEditor } from "./faq-editor";
import { GalleryEditor } from "./gallery-editor";
import { HeroEditor } from "./hero-editor";
import { HoursEditor } from "./hours-editor";
import { PaymentsEditor } from "./payments-editor";
import { ReviewEditor } from "./review-editor";
import { SocialEditor } from "./social-editor";
import type { EditorProps } from "./types";
import { UpdateEditor } from "./update-editor";
import { OrderChargesEditor } from "./order-charges-editor";
import { FooterLogoEditor } from "./footer-logo-editor";
import { isExternalSection } from "./external-editor";
import { VisitorMessagesEditor } from "./visitor-messages-editor";
import { PageLabelsEditor } from "./page-labels-editor";
import { TranslateButton } from "../translations/translate-button";

export function sectionTitle(section: string, locale: Locale, isNew: boolean): string {
  const titles: Record<string, [string, string]> = {
    "profile-hero": ["Business details", "بيانات النشاط"],
    "add-contact": ["Save contact button", "زر حفظ جهة الاتصال"],
    "contact-actions": ["Contact buttons", "أزرار التواصل"],
    update: ["Update banner", "شريط التحديث"],
    services: ["Service", "الخدمة"],
    reviews: ["Customer review", "تقييم العميل"],
    about: ["About", "نبذة عنا"],
    gallery: ["Gallery photo", "صورة المعرض"],
    "catalog-products": ["Product", "المنتج"],
    "catalog-categories": ["Categories", "الفئات"],
    "catalog-offers": ["Offers", "العروض"],
    "catalog-import": ["Import catalog", "استيراد الكتالوج"],
    "order-charges": ["Charges and offers", "الرسوم والعروض"],
    "visitor-messages": ["Button messages", "رسائل الأزرار"],
    "page-labels": ["Button and title text", "نصوص الأزرار والعناوين"],
    "order-modes": ["Order types and times", "أنواع الطلب ومواعيدها"],
    "social-links": ["Social link", "رابط التواصل"],
    "opening-hours": ["Opening hours", "ساعات العمل"],
    branches: ["Branch", "الفرع"],
    faq: ["Question", "سؤال"],
    "payment-options": ["Payment options", "طرق الدفع"],
    "profile-footer": ["Footer logo", "شعار التذييل"],
    wifi: ["Wi-Fi", "الواي فاي"],
  };
  const [en, ar] = titles[section] ?? ["Section", "القسم"];
  const base = pick(locale, en, ar);
  return isNew ? pick(locale, `New ${base.toLowerCase()}`, `${base} جديد`) : base;
}

/** Every profile section id that has an editor here (page-labels is opened from the button above the preview), plus the
 * self-saving catalog, offers, order type and Wi-Fi editors. */
const PROFILE_EDITOR_IDS = [
  "profile-hero", "profile-footer", "add-contact", "contact-actions", "update", "services", "reviews", "about",
  "gallery", "social-links", "opening-hours", "branches", "faq", "payment-options", "order-charges", "visitor-messages",
  "page-labels",
];

/** True when a bridge select may open an editor. Fixed chrome and unknown ids are not editable. */
export function isEditableSection(section: string): boolean {
  return PROFILE_EDITOR_IDS.includes(section) || isExternalSection(section);
}

/** Plural name for a list window (the cards of one section), as opposed to one card's title. */
export function listTitle(section: string, locale: Locale): string {
  const names: Record<string, [string, string]> = {
    services: ["Services", "الخدمات"],
    reviews: ["Reviews", "التقييمات"],
    gallery: ["Gallery", "معرض الصور"],
    "social-links": ["Social links", "روابط التواصل"],
    branches: ["Branches", "الفروع"],
    faq: ["FAQs", "الأسئلة الشائعة"],
  };
  const pair = names[section];
  return pair ? pick(locale, pair[0], pair[1]) : sectionTitle(section, locale, false);
}

/** The section's editor, with the second-language button above it when the page has the language switch on. */
export function SectionEditor({ section, ...props }: EditorProps & { section: string }) {
  const body = sectionBody(section, props);
  if (!body) return null;
  return (
    <>
      <TranslateButton section={section} {...props} />
      {body}
    </>
  );
}

function sectionBody(section: string, props: EditorProps) {
  switch (section) {
    case "profile-hero": return <HeroEditor {...props} />;
    case "profile-footer": return <FooterLogoEditor {...props} />;
    case "add-contact": return <ContactEditor {...props} section="add-contact" />;
    case "contact-actions": return <ContactEditor {...props} section="contact-actions" />;
    case "update": return <UpdateEditor {...props} />;
    case "services": return <CardItemEditor {...props} section="services" />;
    case "reviews": return <ReviewEditor {...props} />;
    case "about": return <AboutEditor {...props} />;
    case "gallery": return <GalleryEditor {...props} />;
    case "social-links": return <SocialEditor {...props} />;
    case "opening-hours": return <HoursEditor {...props} />;
    case "branches": return <BranchEditor {...props} />;
    case "faq": return <FaqEditor {...props} />;
    case "payment-options": return <PaymentsEditor {...props} />;
    case "order-charges": return <OrderChargesEditor {...props} />;
    case "visitor-messages": return <VisitorMessagesEditor {...props} />;
    case "page-labels": return <PageLabelsEditor {...props} />;
    default:
      // Unknown sections are ignored by the screen, so this branch only guards a typo in a new section id.
      return null;
  }
}

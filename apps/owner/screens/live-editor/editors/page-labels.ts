// Owns the owner's view of the guest page's renamable titles and buttons (profile-view `labels`): the groups and owner-facing
// names, each label's built-in text in both languages (shown in its empty box), writing one label, the Done check and the
// font warning on English pages. Excludes the server rules (workers/.../domain/profile-labels.ts, which this mirrors) and
// the page's own copy (profile-ui/site/site-copy.ts; a unit test keeps the Arabic defaults here equal to it).
import { PAGE_LABELS, defaultFooterWord, isPlainLabel, type LabelGroup, type LabelId } from "@/workers/phase1-foundation/src/domain/profile-labels";
import { businessTypeLabels } from "@/workers/phase1-foundation/src/domain/business-type-wording";
import { pick, type Locale } from "../copy";
import type { ProfileModel } from "../profile-model";

export const LABEL_GROUPS: Array<{ id: LabelGroup; en: string; ar: string }> = [
  { id: "titles", en: "Section titles", ar: "عناوين الأقسام" },
  { id: "home", en: "Home page buttons", ar: "أزرار الصفحة الرئيسية" },
  { id: "menu", en: "Menu and offers", ar: "المنيو والعروض" },
  { id: "cart", en: "Cart", ar: "السلة" },
];

/** Owner-facing name of each label and its built-in Arabic text (the English text is PAGE_LABELS[id].key). */
export const LABEL_NAMES: Record<LabelId, { en: string; ar: string; defaultAr: string }> = {
  servicesTitle: { en: "Services", ar: "الخدمات", defaultAr: "الخدمات" },
  topPicksTitle: { en: "Top picks", ar: "الاختيارات المميزة", defaultAr: "اختيارات مميزة" },
  reviewsTitle: { en: "Reviews", ar: "التقييمات", defaultAr: "التقييمات" },
  galleryTitle: { en: "Gallery", ar: "معرض الصور", defaultAr: "معرض الصور" },
  socialTitle: { en: "Social links", ar: "روابط التواصل", defaultAr: "روابط التواصل" },
  hoursTitle: { en: "Opening hours", ar: "ساعات العمل", defaultAr: "ساعات العمل" },
  locationsTitle: { en: "Branches", ar: "الفروع", defaultAr: "الفروع" },
  faqTitle: { en: "FAQs", ar: "الأسئلة الشائعة", defaultAr: "الأسئلة الشائعة" },
  paymentsTitle: { en: "Payment options", ar: "طرق الدفع", defaultAr: "طرق الدفع" },
  // its built-in text is a word of the business name (footerWordDefault), so it has no fixed default
  footerWord: { en: "Big word in the footer", ar: "الكلمة الكبيرة في آخر الصفحة", defaultAr: "" },
  addContact: { en: "Save contact button", ar: "زر حفظ جهة الاتصال", defaultAr: "إضافة إلى جهات الاتصال" },
  bookNow: { en: "Book now button on services", ar: "زر الحجز في الخدمات", defaultAr: "احجز الآن" },
  call: { en: "Call button", ar: "زر الاتصال", defaultAr: "اتصل" },
  whatsapp: { en: "WhatsApp button", ar: "زر واتساب", defaultAr: "واتساب" },
  directions: { en: "Directions button", ar: "زر الاتجاهات", defaultAr: "الاتجاهات" },
  reviews: { en: "Reviews button", ar: "زر التقييمات", defaultAr: "التقييمات" },
  wifi: { en: "Wi-Fi button", ar: "زر الواي فاي", defaultAr: "واي فاي" },
  menuTitle: { en: "Menu page title", ar: "عنوان صفحة المنيو", defaultAr: "اعثر على مفضلتك القادمة." },
  offersTitle: { en: "Offers title", ar: "عنوان العروض", defaultAr: "عروض تستحق التوقف" },
  categoriesTitle: { en: "Categories title", ar: "عنوان الفئات", defaultAr: "تصفح الفئات" },
  getOffer: { en: "Offer button", ar: "زر العرض", defaultAr: "احصل على العرض" },
  addToCart: { en: "Add to cart button", ar: "زر الإضافة إلى السلة", defaultAr: "أضف إلى السلة" },
  seeMore: { en: "See more button", ar: "زر عرض المزيد", defaultAr: "عرض المزيد" },
  seeLess: { en: "See less button", ar: "زر عرض أقل", defaultAr: "عرض أقل" },
  browseMenu: { en: "Empty cart button", ar: "زر السلة الفارغة", defaultAr: "تصفح القائمة" },
  confirm: { en: "Send order button", ar: "زر إرسال الطلب", defaultAr: "أرسل الطلب" },
  confirmWhatsapp: { en: "Send on WhatsApp button", ar: "زر الإرسال على واتساب", defaultAr: "أرسل على واتساب" },
  orderTogether: { en: "Group order button", ar: "زر الطلب الجماعي", defaultAr: "شارك السلة مع أصدقائك" },
  getWifi: { en: "Get Wi-Fi button", ar: "زر الحصول على الواي فاي", defaultAr: "احصل على الواي فاي" },
};

/** Labels in one group, in the order the page shows them. */
export const labelsIn = (group: LabelGroup): LabelId[] =>
  (Object.keys(PAGE_LABELS) as LabelId[]).filter((id) => PAGE_LABELS[id].group === group);

/** The text the page shows when the owner leaves the label empty: the business type's wording, else the built-in text. */
export const labelDefault = (id: LabelId, language: "en" | "ar", presetId?: string | null): string =>
  businessTypeLabels(presetId, language)[id] ?? (language === "ar" ? LABEL_NAMES[id].defaultAr : PAGE_LABELS[id].key);

/** The footer word the page shows when the owner leaves it empty: one word of the business name (the page's own rule). */
export const footerWordDefault = (model: ProfileModel): string =>
  defaultFooterWord(model.brandName || model.businessName, model.language);

type LabelBag = Record<string, unknown>;

/** The model after one edit: a blank label is left out, so the page uses its built-in text; no labels left, no `labels`. */
export function withLabel(model: ProfileModel, id: LabelId, text: string): ProfileModel {
  const next: LabelBag = { ...((model.labels as LabelBag | undefined) ?? {}) };
  if (text.trim()) next[id] = text;
  else delete next[id];
  const out: ProfileModel = { ...model, labels: next };
  if (Object.keys(next).length === 0) delete out.labels;
  return out;
}


/** One sentence when a label can't be saved (too long, or a mark the page can't show), else null. */
export function labelsProblem(model: ProfileModel, locale: Locale): string | null {
  const labels = (model.labels as LabelBag | undefined) ?? {};
  for (const id of Object.keys(PAGE_LABELS) as LabelId[]) {
    const text = labels[id];
    if (typeof text !== "string") continue;
    const name = pick(locale, LABEL_NAMES[id].en, LABEL_NAMES[id].ar);
    if (text.length > PAGE_LABELS[id].max) {
      return pick(locale, `${name}: keep it to ${PAGE_LABELS[id].max} characters.`, `${name}: بحد أقصى ${PAGE_LABELS[id].max} حرفًا.`);
    }
    if (!isPlainLabel(text)) return pick(locale, `${name}: remove < > " \` and \\.`, `${name}: احذف الرموز < > " \` و\\.`);
  }
  return null;
}

/** True when English text has letters outside plain A to Z, which the English page's font may draw in a fallback font. */
export const mayLookDifferent = (text: string): boolean => /[^ -~]/.test(text);

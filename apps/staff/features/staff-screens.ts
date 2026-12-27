/** Title and subtitle of each staff operations screen (the last part of its address), in both languages. Display only. */
import type { StaffLocale } from "./staff-labels";

type Copy = { title: string; subtitle: string };
const SCREENS: Record<string, { en: Copy; ar: Copy }> = {
  analytics: {
    en: { title: "Analytics", subtitle: "Daily presses on the page buttons and menu items." },
    ar: { title: "التحليلات", subtitle: "عدد الضغطات اليومية على أزرار الصفحة." },
  },
  grants: {
    en: { title: "Owner invitations", subtitle: "Review owner invitation status for this business." },
    ar: { title: "دعوات المالكين", subtitle: "راجع حالة دعوات المالكين لهذا النشاط." },
  },
  media: {
    en: { title: "Media library", subtitle: "Search this business's photos and see which page each one belongs to." },
    ar: { title: "مكتبة الوسائط", subtitle: "ابحث في صور هذا النشاط واعرف الصفحة التي تتبعها كل صورة." },
  },
  schedules: {
    en: { title: "Schedules", subtitle: "Opening hours, offers and announcements for a page." },
    ar: { title: "الجداول", subtitle: "ساعات العمل والعروض والإعلانات لكل صفحة." },
  },
  cards: {
    en: { title: "Card inventory", subtitle: "Search card inventory, assign, reassign or deactivate cards." },
    ar: { title: "مخزون البطاقات", subtitle: "ابحث في البطاقات، واربطها أو انقلها أو أوقفها." },
  },
  manufacturing: {
    en: { title: "Manufacturing", subtitle: "Create card batches and download their files." },
    ar: { title: "التصنيع", subtitle: "أنشئ دفعات البطاقات ونزّل ملفاتها." },
  },
  audit: {
    en: { title: "Audit log", subtitle: "Search a read-only business activity log." },
    ar: { title: "سجل التدقيق", subtitle: "ابحث في سجل نشاط النشاط التجاري، للقراءة فقط." },
  },
  recovery: {
    en: { title: "Support & recovery", subtitle: "Unfinished publishes and catalog repairs." },
    ar: { title: "الدعم والاسترداد", subtitle: "عمليات النشر غير المكتملة وإصلاحات الكتالوج." },
  },
  "slug-review": {
    en: { title: "New address requests", subtitle: "Approve or reject each new web address." },
    ar: { title: "طلبات العنوان الجديد", subtitle: "الموافقة على كل عنوان ويب جديد أو رفضه." },
  },
  access: {
    en: { title: "Staff access", subtitle: "Staff members and what each one can do." },
    ar: { title: "صلاحيات الفريق", subtitle: "أعضاء الفريق وما يستطيع كل منهم فعله." },
  },
  settings: {
    en: { title: "Business settings", subtitle: "Brand colours and images, plan, and the business name and archive status." },
    ar: { title: "إعدادات النشاط", subtitle: "ألوان الهوية وصورها، والخطة، واسم النشاط وحالة الأرشفة." },
  },
  leads: {
    en: { title: "Leads", subtitle: "Wi-Fi sign-ups for a page." },
    ar: { title: "العملاء المحتملون", subtitle: "تسجيلات الواي فاي لكل صفحة." },
  },
};
const FALLBACK = {
  en: { title: "Business settings", subtitle: "Brand, plan and business name." },
  ar: { title: "إعدادات النشاط", subtitle: "الهوية والخطة واسم النشاط." },
};

/** The screen's own title and subtitle; an unknown screen reads as business settings, never as English in Arabic. */
export function staffScreenCopy(leaf: string, locale: StaffLocale): Copy {
  return (SCREENS[leaf] ?? FALLBACK)[locale];
}

export const staffScreenIds = Object.keys(SCREENS);

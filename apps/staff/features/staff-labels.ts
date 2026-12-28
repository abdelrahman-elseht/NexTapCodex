/** Staff workspace labels grouped by screen; technical identifiers remain untranslated. */
export const staffLabels = {
  en: {
    navigation: {
      workspace: "Workspace", directory: "Business directory", overview: "Overview", branches: "Branches & pages", profile: "Page details",
      operations: "Operations", grants: "Owner invitations", media: "Media", publish: "Schedules & publish", analytics: "Analytics", leads: "Leads",
      admin: "Administration", cards: "Cards", manufacturing: "Manufacturing", "slug-review": "Address requests", audit: "Audit log", recovery: "Support & recovery", palettes: "Color palettes", "page-refresh": "Refresh pages", access: "Staff access", settings: "Settings",
    },
    directory: { title: "Business directory", description: "Find a business you can work on.", business: "Business", status: "Status", branches: "Branches", updated: "Last updated", newBusiness: "New business", businesses: "Businesses", results: "Business results", start: "Start a business" },
    overview: { title: "Business overview", context: "Selected business", status: "Business status", activity: "Recent activity", branches: "Branches & pages", brand: "Business brand", refresh: "Refresh" },
    shell: { groups: ["Workspace", "Operations", "Administration"], actions: ["Open business directory", "Create business", "Business overview", "Open page details", "Contact NexTap support"], actionGroups: ["Workspace", "Workspace", "Selected business", "Selected business", "Help"], switchArabic: "Switch language to Arabic", switchEnglish: "Switch language to English", loading: "Loading…", unavailable: "This staff page is not available.", return: "Return to workspace" },
  },
  ar: {
    navigation: {
      workspace: "مساحة العمل", directory: "دليل الأنشطة", overview: "نظرة عامة", branches: "الفروع والصفحات", profile: "تفاصيل الصفحة",
      operations: "العمليات", grants: "دعوات المالكين", media: "الوسائط", publish: "الجداول والنشر", analytics: "التحليلات", leads: "العملاء المحتملون",
      admin: "الإدارة", cards: "البطاقات", manufacturing: "التصنيع", "slug-review": "طلبات العنوان", audit: "سجل التدقيق", recovery: "الدعم والاسترداد", palettes: "لوحات الألوان", "page-refresh": "تحديث الصفحات", access: "صلاحيات الفريق", settings: "الإعدادات",
    },
    directory: { title: "دليل الأنشطة", description: "ابحث عن نشاط يمكنك العمل عليه.", business: "النشاط التجاري", status: "الحالة", branches: "الفروع", updated: "آخر تحديث", newBusiness: "نشاط تجاري جديد", businesses: "الأنشطة التجارية", results: "نتائج البحث عن الأنشطة", start: "بدء نشاط تجاري" },
    overview: { title: "نظرة عامة", context: "النشاط المحدد", status: "حالة النشاط", activity: "النشاط الأخير", branches: "الفروع والصفحات", brand: "هوية النشاط التجاري", refresh: "تحديث" },
    shell: { groups: ["مساحة العمل", "العمليات", "الإدارة"], actions: ["فتح دليل الأنشطة", "إنشاء نشاط تجاري", "نظرة عامة على النشاط", "فتح تفاصيل الصفحة", "التواصل مع دعم NexTap"], actionGroups: ["مساحة العمل", "مساحة العمل", "النشاط المحدد", "النشاط المحدد", "المساعدة"], switchArabic: "التبديل إلى العربية", switchEnglish: "التبديل إلى الإنجليزية", loading: "جارٍ التحميل…", unavailable: "صفحة فريق العمل هذه غير متاحة.", return: "العودة إلى مساحة العمل" },
  },
} as const;

export type StaffLocale = keyof typeof staffLabels;

export function formatStaffDate(value: string | null | undefined, locale: StaffLocale, timeZone?: string): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  const options: Intl.DateTimeFormatOptions = { dateStyle: "medium", timeStyle: "short" };
  const language = locale === "ar" ? "ar" : "en";
  try { return new Intl.DateTimeFormat(language, timeZone ? { ...options, timeZone } : options).format(date); }
  catch { return new Intl.DateTimeFormat(language, options).format(date); } // a time zone name the browser does not know
}

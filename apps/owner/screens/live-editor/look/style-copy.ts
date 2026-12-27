// Owns the style screen's words when it is opened from the page: setup's own words, with its everyday Arabic replaced by
// the formal Arabic the app speaks (owner decision 2026-12-25). Excludes the screen (style-screen.tsx).
import { copyFor, type OnboardingCopy } from "@/apps/owner/screens/onboarding/copy";
import type { Locale } from "../copy";

export function styleCopy(locale: Locale): OnboardingCopy {
  const copy = copyFor(locale);
  if (locale !== "ar") return copy;
  return {
    ...copy,
    page: {
      ...copy.page,
      chooseStyle: "اختر شكل صفحتك",
      fixedStyle: "شكل صفحتك",
      sheetTitle: (name: string) => `تثبيت شكل ${name}؟`,
      sheetBody: "ستكمل بهذا الشكل. تختار الشكل مرة واحدة، وبعدها لا يغيّره إلا NexTap.",
    },
    styles: {
      ...copy.styles,
      forYou: "لك",
      colourGroup: "اللون",
      moodGroup: "الطابع",
      closest: "الأقرب لألوان الشعار",
      full: "عرض الصفحة كاملة",
      use: "استخدم هذا الشكل",
      once: "تختار الشكل مرة واحدة. بعدها لا يغيّره إلا NexTap.",
      strip: "كل أشكال هذه المجموعة",
      show: (name: string) => `اعرض شكل ${name}`,
      search: "ابحث عن شكل",
      searchHint: "ابحث بالاسم أو اللون",
      clear: "امسح البحث",
      noResults: "لا يوجد شكل بهذا الاسم. جرّب اسمًا أو لونًا آخر.",
      results: (count: number) => (count === 1 ? "شكل واحد" : count === 2 ? "شكلان" : count <= 10 ? `${count} أشكال` : `${count} شكلًا`),
      previous: "الشكل السابق",
      next: "الشكل التالي",
      closePreview: "إغلاق المعاينة",
      yours: "اسمك وشعارك وغلافك. والباقي أمثلة.",
      demoName: "نشاطك",
      loading: "جارٍ تجهيز المعاينة…",
      failed: "تأخرت المعاينة. اضغط وحاول مرة أخرى",
      cardLabel: (name: string) => `صفحتك بشكل ${name}`,
    },
  };
}

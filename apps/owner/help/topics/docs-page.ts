// The guest page (Pages): the general "change something" document (docs-page-lessons.ts has those with lessons). Button names are quoted as the app shows them.
import type { HelpDoc } from "../types";

const openPages = { shot: { screen: "overview", ring: "nav.pages" } as const, title: { en: "Open Pages", ar: "افتح «الصفحات»" } };

export const pageDocs: HelpDoc[] = [
  {
    id: "edit", screen: "pages", related: "old-page",
    title: { en: "Change something on your page", ar: "تغيير حاجة في صفحتك" },
    job: { en: "change something on my page", ar: "أغيّر حاجة في صفحتي" },
    words: { en: "edit page text photo cover logo opening hours offer discount menu publish design", ar: "تعديل الصفحة صورة غلاف لوجو مواعيد ساعات العمل عرض خصم المنيو نشر" },
    steps: [
      { ...openPages, line: { en: "Your page looks as guests see it.", ar: "هتلاقي صفحتك زي ما العملاء بيشوفوها." } },
      {
        title: { en: "Tap the thing you want to change", ar: "دوس على الحاجة اللي عايز تغيرها" },
        tips: [{ en: "A new offer starts now and ends after 7 days. For other dates, set Starts and Ends on a product's offer, or use Planned changes.", ar: "العرض الجديد بيبدأ دلوقتي ويخلص بعد ٧ أيام. لو عايز مواعيد تانية، حدد «يبدأ» و«ينتهي» في عرض المنتج، أو استخدم «تغييرات مجدولة».", need: { feature: "offers" } }],
      },
      { shot: { screen: "pages", ring: "pages.publish" }, title: { en: "Tap Publish", ar: "دوس «نشر»" }, line: { en: "Guests see the change after publishing.", ar: "العملاء بيشوفوا التغيير بعد النشر." } },
    ],
  },
];

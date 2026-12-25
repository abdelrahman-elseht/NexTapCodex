// The guest page (Pages): the general "change something" document (docs-page-lessons.ts has those with lessons). Button names are quoted as the app shows them.
import type { HelpDoc } from "../types";

const openPages = { shot: { screen: "overview", ring: "nav.pages" } as const, title: { en: "Open Your page", ar: "افتح «صفحتك»" } };

export const pageDocs: HelpDoc[] = [
  {
    id: "edit", screen: "pages", related: "old-page",
    title: { en: "Change something on your page", ar: "تغيير حاجة في صفحتك" },
    job: { en: "change something on my page", ar: "أغيّر حاجة في صفحتي" },
    words: { en: "edit page text photo cover logo opening hours offer discount menu publish design", ar: "تعديل الصفحة صورة غلاف لوجو مواعيد ساعات العمل عرض خصم المنيو نشر" },
    steps: [
      { ...openPages, line: { en: "It asks what you want to change.", ar: "هتسألك «ماذا تريد أن تغيّر؟»." } },
      {
        title: { en: "Tap the thing you want to change", ar: "دوس على الحاجة اللي عايز تغيرها" },
        line: { en: "Not in the first four? Tap Everything else.", ar: "مش في الأربعة الأولانيين؟ دوس «كل الباقي»." },
        tips: [{ en: "A new offer starts now and ends after 7 days. For other dates, set Starts and Ends on a product's offer, or use Planned changes.", ar: "العرض الجديد بيبدأ دلوقتي ويخلص بعد ٧ أيام. لو عايز مواعيد تانية، حدد «يبدأ» و«ينتهي» في عرض المنتج، أو استخدم «تغييرات مجدولة».", need: { feature: "offers" } },
          { en: "Closed or different hours today? In Opening hours, tap Holiday or special day, then Closed today or Different hours today, then Publish.", ar: "مقفول أو مواعيدك مختلفة النهارده؟ في «ساعات العمل» دوس «إجازة أو يوم خاص»، وبعدين «مغلق اليوم» أو «مواعيد مختلفة اليوم»، وبعدين انشر." }],
      },
      { shot: { screen: "pages", ring: "pages.publish" }, title: { en: "Tap Publish", ar: "دوس «نشر»" }, line: { en: "Guests see the change after publishing.", ar: "العملاء بيشوفوا التغيير بعد النشر." } },
    ],
  },
  {
    id: "order-times", screen: "pages", need: { feature: "cart", store: true },
    title: { en: "When guests can order", ar: "العملاء يطلبوا إمتى" },
    words: { en: "order times hours when accept orders always on off own times closed", ar: "مواعيد الطلبات اوقات الطلب امتى شغال دايما مقفول مواعيد خاصة" },
    steps: [
      { title: { en: "Open Your page, Everything else, then Ordering", ar: "افتح «صفحتك»، وبعدين «كل الباقي»، وبعدين «الطلب»" } },
      {
        title: { en: "Choose when each type takes orders", ar: "اختار كل نوع بياخد طلبات إمتى" },
        line: { en: "Follows opening hours, Its own times, Always on or Off.", ar: "«زي مواعيد العمل» أو «مواعيد خاصة» أو «شغال دايمًا» أو «مقفول»." },
        tips: [{ en: "You can start or stop earlier or later.", ar: "تقدر تخليه يبدأ أو يقف بدري أو متأخر." }],
        careful: [{ en: "A day marked closed, or Stop orders, closes a type even when it is Always on.", ar: "اليوم المتعلّم مقفول، أو إيقاف الطلبات، بيقفل النوع حتى لو شغال دايمًا." }],
      },
      { title: { en: "Tap Done, then Publish", ar: "دوس «تم» وبعدين «نشر»" }, line: { en: "Guests see the times after publishing.", ar: "العملاء بيشوفوا المواعيد بعد النشر." } },
    ],
  },
];

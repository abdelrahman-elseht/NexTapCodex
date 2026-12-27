// The guest page (Your page): the general "change something" document (docs-page-lessons.ts has those with lessons). Button names are quoted as the app shows them.
import type { HelpDoc } from "../types";

const openPages = { shot: { screen: "overview", ring: "nav.pages" } as const, title: { en: "Open Your page", ar: "افتح «صفحتك»" } };

export const pageDocs: HelpDoc[] = [
  {
    id: "edit", screen: "pages", related: "old-page",
    title: { en: "Change something on your page", ar: "تغيير شيء في صفحتك" },
    job: { en: "change something on my page", ar: "أغيّر شيئًا في صفحتي" },
    words: { en: "edit page text photo cover logo opening hours offer discount menu publish design", ar: "تعديل تغيير أغير حاجة الصفحة صورة غلاف لوجو شعار مواعيد ساعات العمل عرض خصم المنيو نشر" },
    steps: [
      { ...openPages, line: { en: "It asks what you want to change.", ar: "تسألك «ماذا تريد أن تغيّر؟»." } },
      {
        title: { en: "Tap the thing you want to change", ar: "اضغط على ما تريد تغييره" },
        line: { en: "Not in the first four? Tap Everything else.", ar: "ليس في الأربعة الأولى؟ اضغط «كل الباقي»." },
        tips: [{ en: "A new offer starts now and ends after 7 days. For other dates, set Starts and Ends on a product's offer, or use Planned changes.", ar: "العرض الجديد يبدأ الآن وينتهي بعد 7 أيام. لمواعيد أخرى، حدد «يبدأ» و«ينتهي» في عرض المنتج، أو استخدم «تغييرات مجدولة».", need: { feature: "offers" } },
          { en: "Closed or different hours today? In Opening hours, tap Holiday or special day, then Closed today or Different hours today, then Publish.", ar: "مغلق أو مواعيدك مختلفة اليوم؟ في «ساعات العمل» اضغط «إجازة أو يوم خاص»، ثم «مغلق اليوم» أو «مواعيد مختلفة اليوم»، ثم انشر." }],
      },
      { shot: { screen: "pages", ring: "pages.publish" }, title: { en: "If a Publish button shows, tap it", ar: "إذا ظهر زر «نشر»، اضغط عليه" }, line: { en: "Guests see the change after publishing.", ar: "يرى العملاء التغيير بعد النشر." } },
    ],
  },
  {
    id: "order-times", screen: "pages", need: { feature: "cart", store: true },
    title: { en: "When guests can order", ar: "متى يطلب العملاء" },
    words: { en: "order times hours when accept orders day and night chosen times closed", ar: "مواعيد الطلبات اوقات الطلب امتى متى شغال دايما مقفول مغلق مواعيد محددة" },
    steps: [
      { title: { en: "Open Your page, Everything else, Ordering, then Order times", ar: "افتح «صفحتك»، ثم «كل الباقي»، ثم «الطلب»، ثم «مواعيد الطلب»" } },
      {
        title: { en: "Choose when you take orders", ar: "اختر متى تستقبل الطلبات" },
        line: { en: "While we are open, Day and night or Chosen times.", ar: "«أثناء ساعات العمل» أو «ليلًا ونهارًا» أو «مواعيد محددة»." },
        tips: [{ en: "You can start or stop a bit earlier or later.", ar: "يمكنك البدء أو الإيقاف قبل أو بعد بقليل." }],
        careful: [{ en: "A day marked closed closes every way, even Day and night. Stop orders does too.", ar: "اليوم المعلَّم مغلقًا يوقف كل الطرق حتى «ليلًا ونهارًا»، وكذلك «إيقاف الطلبات»." }],
      },
      { title: { en: "Tap Done, then Publish", ar: "اضغط «تم» ثم «نشر»" }, line: { en: "Guests see the times after publishing.", ar: "يرى العملاء المواعيد بعد النشر." } },
    ],
  },
];

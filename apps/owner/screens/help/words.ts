// Help's own headings and buttons; topic words live in help/topics.
import { contactName } from "../../contact";
const en = {
  title: "How can we help?", search: "Search help", clear: "Clear search", want: "I want to...", allJobs: "See all jobs",
  allScreens: "See all screens", jobsTitle: "All jobs", screensTitle: "All screens", questions: "Common questions",
  questionsAbout: "Questions about {q}", none: "Nothing found", gone: "That help page is not for your plan, or it moved.", contact: contactName.en, back: "Back", next: "Next step",
  previous: "Back", stepOf: "Step {n} of {total}", show: "Show me in the app", onCounter: "Try it on the cashier phone: tap Help there.", counterTitle: "Help", examplesLater: "Opens when nothing is waiting for you.", pictures: "See the steps with pictures",
  wrong: "What can go wrong", tip: "Tip: ", video: "Watch video", devices: "On your phone or computer", loading: "Loading",
};
const ar: typeof en = {
  title: "كيف يمكننا مساعدتك؟", search: "ابحث في المساعدة", clear: "امسح البحث", want: "أريد أن...", allJobs: "كل المهام",
  allScreens: "كل الشاشات", jobsTitle: "كل المهام", screensTitle: "كل الشاشات", questions: "أسئلة شائعة",
  questionsAbout: "أسئلة عن {q}", none: "لا توجد نتائج", gone: "صفحة المساعدة هذه ليست في باقتك، أو نُقلت.", contact: contactName.ar, back: "رجوع", next: "الخطوة التالية",
  previous: "السابقة", stepOf: "خطوة {n} من {total}", show: "أرني في التطبيق", onCounter: "جرّبها على هاتف الكاشير: اضغط «مساعدة» هناك.", counterTitle: "مساعدة", examplesLater: "تُفتح عندما لا يوجد شيء ينتظرك.", pictures: "شاهد الخطوات بالصور",
  wrong: "انتبه", tip: "نصيحة: ", video: "شاهد الفيديو", devices: "على هاتفك أو جهازك", loading: "جارٍ التحميل",
};
export const helpWords = { en, ar };

export const DEVICE_NAMES = {
  iphone: { en: "iPhone or iPad", ar: "آيفون أو آيباد" },
  android: { en: "Android (Chrome)", ar: "أندرويد (كروم)" },
  samsung: { en: "Samsung Internet", ar: "متصفح سامسونج" },
  computer: { en: "Computer (Chrome or Edge)", ar: "كمبيوتر (كروم أو إيدج)" },
  mac: { en: "Mac (Safari)", ar: "ماك (سفاري)" },
} as const;

// Help's own headings and buttons; topic words live in help/topics.
import { contactName } from "../../contact";
const en = {
  title: "How can we help?", search: "Search help", clear: "Clear search", want: "I want to...", allJobs: "See all jobs",
  allScreens: "See all screens", jobsTitle: "All jobs", screensTitle: "All screens", questions: "Common questions",
  questionsAbout: "Questions about {q}", none: "Nothing found", gone: "That help page is not for your plan, or it moved.", contact: contactName.en, back: "Back", next: "Next step",
  previous: "Back", stepOf: "Step {n} of {total}", show: "Show me in the app", onCounter: "Try it on the cashier phone: tap Help there.", counterTitle: "Help", pictures: "See the steps with pictures",
  wrong: "What can go wrong", tip: "Tip: ", video: "Watch video", devices: "On your phone or computer", loading: "Loading",
};
const ar: typeof en = {
  title: "محتاج مساعدة في إيه؟", search: "دوّر في المساعدة", clear: "امسح البحث", want: "عايز...", allJobs: "شوف كل الحاجات",
  allScreens: "شوف كل الشاشات", jobsTitle: "كل الحاجات", screensTitle: "كل الشاشات", questions: "أسئلة بتتكرر",
  questionsAbout: "أسئلة عن {q}", none: "ملقيناش حاجة", gone: "صفحة المساعدة دي مش في باقتك، أو اتنقلت.", contact: contactName.ar, back: "رجوع", next: "اللي بعدها",
  previous: "اللي قبلها", stepOf: "خطوة {n} من {total}", show: "ورّيني في التطبيق", onCounter: "جرّبها على موبايل الكاشير: دوس «مساعدة» هناك.", counterTitle: "مساعدة", pictures: "شوف الخطوات بالصور",
  wrong: "خلي بالك", tip: "نصيحة: ", video: "شاهد الفيديو", devices: "على موبايلك أو جهازك", loading: "جارٍ التحميل",
};
export const helpWords = { en, ar };

export const DEVICE_NAMES = {
  iphone: { en: "iPhone or iPad", ar: "آيفون أو آيباد" },
  android: { en: "Android (Chrome)", ar: "أندرويد (كروم)" },
  samsung: { en: "Samsung Internet", ar: "متصفح سامسونج" },
  computer: { en: "Computer (Chrome or Edge)", ar: "كمبيوتر (كروم أو إيدج)" },
  mac: { en: "Mac (Safari)", ar: "ماك (سفاري)" },
} as const;

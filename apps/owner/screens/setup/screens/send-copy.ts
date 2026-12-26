// The words of the "send" screen in both languages. Excludes the frame's words (../copy.ts).
import { arCount, enCount, type ArabicForms } from "@/apps/shared/plural";
import type { Locale } from "../../onboarding/types";

const en = {
  title: "Send us what you have",
  sub: "We fill in your page and menu. You only check.",
  plainTitle: "Add your logo and a photo",
  plainSub: "You type the rest, step by step.",
  name: "Your name",
  tiles: { logo: "Logo", cover: "Cover photo", social: "Your social pages", menu: "Menu photos or PDF" },
  empty: { logo: "Shown in a circle", cover: "The big photo", social: "Add screenshots", menu: "Add photos or a PDF" },
  added: "Added",
  bigPhoto: "The big photo",
  adding: "Adding…",
  reading: "Reading…",
  openingPdf: "Opening your PDF…",
  addAgain: "Add again",
  notRead: "Not read yet",
  shots: (n: number) => enCount(n, "screenshot"),
  pages: (n: number) => enCount(n, "page"),
  couldNotRead: (n: number) => `Could not read ${n}`,
  fill: "From these we fill in",
  filled: ["Name and place", "Phone numbers", "Opening hours", "Colours and look", "Services, questions"],
  menu: "Your whole menu",
  limits: "Up to 20 menu photos, 20\u00a0MB each.",
  limit: "Up to 20\u00a0MB each.",
  read: "Read my photos",
  none: "I have no photos. I'll type",
  unclear: {
    social: (n: number) => (n === 1 ? "1 screenshot was not clear" : `${n} screenshots were not clear`),
    menu: (n: number) => (n === 1 ? "1 menu page was not clear" : `${n} menu pages were not clear`),
    others: (n: number) => (n === 0 ? "Send a clearer one." : n === 1 ? "The other 1 was read." : `The other ${n} were read.`),
    unrelated: (n: number) => (n === 1 ? "1 screenshot is not about your café" : `${n} screenshots are not about your café`),
  },
  down: { title: "We could not read your photos", note: "Try again, or go on and type." },
  tryAgain: "Try again",
  tooBig: {
    logo: (mb: number) => [`The logo photo is ${mb}\u00a0MB.`, "Choose one under 20\u00a0MB."],
    cover: (mb: number) => [`The cover photo is ${mb}\u00a0MB.`, "Choose one under 20\u00a0MB."],
    social: (n: number, mb: number) => (n === 1 ? [`A screenshot is ${mb}\u00a0MB.`, "Choose one under 20\u00a0MB."] : [`${n} screenshots are over 20\u00a0MB.`, "Choose smaller ones."]),
    menu: (n: number, mb: number) => (n === 1 ? [`A menu file is ${mb}\u00a0MB.`, "Choose one under 20\u00a0MB."] : [`${n} menu files are over 20\u00a0MB.`, "Choose smaller ones."]),
  },
  full: {
    social: (n: number, max: number) => [`${max} screenshots at most.`, `${n} not added.`],
    menu: (n: number, max: number) => [`${max} menu photos at most.`, `${n} not added.`],
  },
  pdfFailed: ["This PDF could not be opened.", "Send photos of its pages."],
  pdfPages: (read: number, total: number) => [`Only ${read} of the ${total} PDF pages were added.`, "20 menu photos at most."],
  notAdded: { logo: ["The logo was not added.", "Choose it again."], cover: ["The cover photo was not added.", "Choose it again."] },
  sheet: {
    title: { social: "Your social pages", menu: "Your menu" },
    more: "Add more",
    close: "Close",
    remove: "Remove photo",
    state: { reading: "Reading…", used: "Read", unusable: "Not clear", unrelated: "Not about your café", ready: "Added", failed: "Not read yet" },
  },
  nameNotSaved: "Your name was not saved. Press again.",
};

export type SendCopy = typeof en;

const SHOTS: ArabicForms = ["لقطة واحدة", "لقطتان", "لقطات", "لقطة"];
const PAGES: ArabicForms = ["صفحة واحدة", "صفحتان", "صفحات", "صفحة"];
const FILES: ArabicForms = ["ملف واحد", "ملفان", "ملفات", "ملفًا"];

const ar: SendCopy = {
  title: "أرسل ما لديك",
  sub: "نملأ صفحتك وقائمتك، وأنت تراجع فقط.",
  plainTitle: "أضف شعارك وصورة",
  plainSub: "وتكتب الباقي خطوة بخطوة.",
  name: "اسمك",
  tiles: { logo: "الشعار", cover: "صورة الغلاف", social: "صفحاتك الاجتماعية", menu: "صور القائمة أو PDF" },
  empty: { logo: "يظهر داخل دائرة", cover: "الصورة الكبيرة", social: "أضف لقطات شاشة", menu: "أضف صورًا أو PDF" },
  added: "أُضيف",
  bigPhoto: "الصورة الكبيرة",
  adding: "جارٍ الإضافة…",
  reading: "جارٍ القراءة…",
  openingPdf: "جارٍ فتح الملف…",
  addAgain: "أضفها مرة أخرى",
  notRead: "لم تُقرأ بعد",
  shots: (n) => arCount(n, ["لقطة شاشة واحدة", "لقطتا شاشة", "لقطات شاشة", "لقطة شاشة"]),
  pages: (n) => arCount(n, PAGES),
  couldNotRead: (n) => `تعذّرت قراءة ${n === 1 ? "واحدة" : n === 2 ? "اثنتين" : n}`,
  fill: "من هذه نملأ",
  filled: ["الاسم والمكان", "أرقام الهاتف", "مواعيد العمل", "الألوان والشكل", "الخدمات والأسئلة"],
  menu: "قائمتك كاملة",
  limits: "حتى 20 صورة للقائمة، و20\u00a0ميجابايت للصورة.",
  limit: "حتى 20\u00a0ميجابايت للصورة.",
  read: "اقرأ صوري",
  none: "ليست لدي صور، سأكتب بنفسي",
  unclear: {
    social: (n) => (n === 1 ? "لقطة واحدة غير واضحة" : n === 2 ? "لقطتان غير واضحتين" : `${arCount(n, SHOTS)} غير واضحة`),
    menu: (n) => (n === 1 ? "صفحة واحدة غير واضحة" : n === 2 ? "صفحتان غير واضحتين" : `${arCount(n, PAGES)} غير واضحة`),
    others: (n) => (n === 0 ? "أرسل صورة أوضح." : "قرأنا الباقي."),
    unrelated: (n) => (n === 1 ? "لقطة واحدة لا تخص مقهاك" : n === 2 ? "لقطتان لا تخصان مقهاك" : `${arCount(n, SHOTS)} لا تخص مقهاك`),
  },
  down: { title: "تعذّرت قراءة صورك", note: "أعد المحاولة، أو تابع واكتب بنفسك." },
  tryAgain: "حاول ثانية",
  tooBig: {
    logo: (mb) => [`صورة الشعار حجمها ${mb}\u00a0ميجابايت.`, "اختر صورة أقل من 20\u00a0ميجابايت."],
    cover: (mb) => [`صورة الغلاف حجمها ${mb}\u00a0ميجابايت.`, "اختر صورة أقل من 20\u00a0ميجابايت."],
    social: (n, mb) => (n === 1 ? [`لقطة شاشة حجمها ${mb}\u00a0ميجابايت.`, "اختر صورة أقل من 20\u00a0ميجابايت."] : [`${arCount(n, SHOTS)} أكبر من 20\u00a0ميجابايت.`, "اختر صورًا أصغر."]),
    menu: (n, mb) => (n === 1 ? [`ملف في القائمة حجمه ${mb}\u00a0ميجابايت.`, "اختر ملفًا أقل من 20\u00a0ميجابايت."] : [`${arCount(n, FILES)} أكبر من 20\u00a0ميجابايت.`, "اختر ملفات أصغر."]),
  },
  full: {
    social: (n, max) => [`${max} لقطة على الأكثر.`, `لم نضف ${arCount(n, ["لقطة واحدة", "لقطتين", "لقطات", "لقطة"])}.`],
    menu: (n, max) => [`${max} صورة للقائمة على الأكثر.`, `لم نضف ${arCount(n, ["صورة واحدة", "صورتين", "صور", "صورة"])}.`],
  },
  pdfFailed: ["تعذّر فتح ملف PDF.", "أرسل صورًا لصفحاته."],
  pdfPages: (read, total) => [`أضفنا ${read} من ${total} صفحة في الملف.`, "20 صورة للقائمة على الأكثر."],
  notAdded: { logo: ["لم يُضف الشعار.", "اختره مرة أخرى."], cover: ["لم تُضف صورة الغلاف.", "اخترها مرة أخرى."] },
  sheet: {
    title: { social: "صفحاتك الاجتماعية", menu: "قائمتك" },
    more: "أضف المزيد",
    close: "إغلاق",
    remove: "إزالة الصورة",
    state: { reading: "جارٍ القراءة…", used: "قرأناها", unusable: "غير واضحة", unrelated: "لا تخص مقهاك", ready: "أُضيفت", failed: "لم تُقرأ بعد" },
  },
  nameNotSaved: "لم يُحفظ اسمك. اضغط مرة أخرى.",
};

export const sendCopy = (locale: Locale): SendCopy => (locale === "ar" ? ar : en);

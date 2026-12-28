// Owns the words of the "ready-time" screen of the new setup. The two order limits' own words are the Pager devices
// screen's (counter-ring/copy.ts). Excludes the screen (ready-time.tsx).
import { arCount, type ArabicForms } from "@/apps/shared/plural";
import type { Lang } from "./menu-model";

const MINUTES: ArabicForms = ["دقيقة واحدة", "دقيقتان", "دقائق", "دقيقة"];

const en = {
  title: "When is an order ready?", sub: "Guests see a countdown after you accept.", smallSub: "Guests see each item's time on your menu.",
  minutes: (n: number) => `${n} min`, short: (n: number) => `${n} min`,
  longest: (extra: number) => (extra ? `Longest item + ${extra} extra` : "Longest item"),
  noItems: "No item has a time yet.", everyOrder: "Every order", noCountdown: "No countdown", noCountdownShown: "Guests see no countdown.",
  addLater: "Add one to an item on the Products screen at any time.",
  extra: "Extra minutes, for busy moments",
  extraNote: (n: number) => (n === 5 ? "We start with 5 extra minutes. Choose more or less." : n === 0 ? "No extra minutes are added. Choose more if you need them."
    : `${n === 1 ? "1 extra minute is" : `${n} extra minutes are`} added. Choose more or less.`),
  untimed: "If nothing in the order has a time",
  red: "Turn an order red if nobody answers in",
  other: "Other", otherBox: (question: string) => `${question}, in minutes`, unit: "minutes",
  wrong: (min: number, max: number) => `Type a number from ${min} to ${max}.`,
  limits: "Limits against fake orders",
  limitsNow: (table: number, gap: number) => `${table} waiting per table · ${gap ? `${gap} min between orders` : "no wait between orders"}`,
  done: "Done", use: "Use these times",
  notSaved: "Not saved yet. Press again.", check: "Check the number you typed.",
  failed: "These settings could not be read.", tryAgain: "Try again",
  branches: "Your business has branches, so each branch sets these on its Pager devices screen.",
  bigger: "A countdown after you accept an order comes with a bigger plan.",
};

const ar: typeof en = {
  title: "متى يجهز الطلب؟", sub: "يرى العميل عدًّا تنازليًا بعد قبول الطلب.", smallSub: "يرى العميل وقت كل صنف في قائمتك.",
  minutes: (n) => arCount(n, MINUTES), short: (n) => `${n} د`,
  longest: (extra) => (extra ? `أطول صنف + ${arCount(extra, ["دقيقة واحدة", "دقيقتين", "دقائق", "دقيقة"])}` : "أطول صنف"),
  noItems: "لا يوجد صنف له وقت بعد.", everyOrder: "كل طلب", noCountdown: "بدون عدّاد", noCountdownShown: "لا يرى العميل عدّادًا.",
  addLater: "أضف وقتًا لأي صنف من شاشة المنتجات في أي وقت.",
  extra: "دقائق إضافية للازدحام",
  extraNote: (n) => (n === 5 ? "نبدأ بخمس دقائق إضافية. اختر أكثر أو أقل." : n === 0 ? "لا تُضاف دقائق إضافية. اختر أكثر إن احتجت."
    : `نضيف ${arCount(n, ["دقيقة إضافية واحدة", "دقيقتين إضافيتين", "دقائق إضافية", "دقيقة إضافية"])}. اختر أكثر أو أقل.`),
  untimed: "إن لم يكن لأي صنف في الطلب وقت",
  red: "يصبح الطلب أحمر إن لم يرد أحد خلال",
  other: "غيره", otherBox: (question) => `${question}، بالدقائق`, unit: "دقيقة",
  wrong: (min, max) => `اكتب رقمًا من ${min} إلى ${max}.`,
  limits: "حدود ضد الطلبات الوهمية",
  limitsNow: (table, gap) => `${arCount(table, ["طلب واحد", "طلبان", "طلبات", "طلبًا"])} للطاولة · ${gap ? `${arCount(gap, MINUTES)} بين طلبين` : "بلا انتظار بين الطلبات"}`,
  done: "تم", use: "استخدم هذه الأوقات",
  notSaved: "لم يُحفظ بعد. اضغط مرة أخرى.", check: "راجع الرقم الذي كتبته.",
  failed: "تعذرت قراءة هذه الإعدادات.", tryAgain: "حاول مرة أخرى",
  branches: "لنشاطك فروع، لذلك يضبط كل فرع هذه الإعدادات من شاشة «أجهزة الاستدعاء» فيه.",
  bigger: "عدّاد التجهيز بعد قبول الطلب متاح في باقة أكبر.",
};

export const readyCopy = (locale: Lang) => (locale === "ar" ? ar : en);
export type ReadyCopy = typeof en;

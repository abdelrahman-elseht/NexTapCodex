// The host's own buttons and labels. Lesson wording lives in help/topics.
import type { Locale } from "../types";

const en = {
  start: "Start", notNow: "Not now", done: "Done", resume: "Continue", stop: "Stop", resumeTitle: "Continue: {title}?",
  close: "Close the lesson", closeTour: "Close the tour", showAll: "Show all steps", hideAll: "Hide the steps",
  back: "Back", next: "Next", goTo: "Go to it", stepOf: "Step {n} of {total}",
};
const ar: typeof en = {
  start: "ابدأ", notNow: "مش دلوقتي", done: "تمام", resume: "كمّل", stop: "وقّف", resumeTitle: "نكمّل: {title}؟",
  close: "اقفل الدرس", closeTour: "اقفل الجولة", showAll: "كل الخطوات", hideAll: "اخفي الخطوات",
  back: "رجوع", next: "التالي", goTo: "روح للزرار", stepOf: "خطوة {n} من {total}",
};
export const hostWords: Record<Locale, typeof en> = { en, ar };

/** Puts the typed value or the item's name into a sentence. */
export const fill = (sentence: string, values: Record<string, string | number>) =>
  sentence.replace(/\{(\w+)\}/g, (whole, key: string) => key in values ? String(values[key]) : whole);

/** A typed price as the product list shows it. */
export const shownValue = (typed: string) => /^\d+(\.\d+)?$/.test(typed.trim()) ? Number(typed).toFixed(2) : typed.trim();

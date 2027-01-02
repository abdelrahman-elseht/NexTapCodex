// The host's own buttons and labels, and the Done sheet's title. Lesson wording lives in help/topics.
import type { Locale, Topic, Words } from "../types";
import type { State } from "./engine";

const en = {
  start: "Start", notNow: "Not now", done: "Done", resume: "Continue", stop: "Stop", resumeTitle: "Continue: {title}?",
  close: "Close the lesson", closeTour: "Close the tour", showAll: "Show all steps", hideAll: "Hide the steps",
  back: "Back", next: "Next", goTo: "Go to it", stepOf: "Step {n} of {total}", count: "{n} of {total}",
  steps: "Read the steps instead", examples: "See example orders",
  offline: "Publish your page first, then guests see it",
  later: "Not yet, I have more changes", savedOnly: "Saved. Only you see it",
  otherPublishes: "Saved. Someone who can publish has to publish it",
};
const ar: typeof en = {
  start: "ابدأ", notNow: "ليس الآن", done: "تم", resume: "أكمل", stop: "إيقاف", resumeTitle: "هل نكمل: {title}؟",
  close: "أغلق الدرس", closeTour: "أغلق الجولة", showAll: "كل الخطوات", hideAll: "إخفاء الخطوات",
  back: "رجوع", next: "التالي", goTo: "انتقل إلى الزر", stepOf: "خطوة {n} من {total}", count: "{n} من {total}",
  steps: "اقرأ الخطوات بدلًا من ذلك", examples: "شاهد أمثلة للطلبات",
  offline: "انشر صفحتك أولًا ليظهر ذلك للعملاء",
  later: "ليس بعد، لدي تعديلات أخرى", savedOnly: "تم الحفظ. أنت فقط من يراه",
  otherPublishes: "تم الحفظ. يلزم أن ينشره من له صلاحية النشر",
};
export const hostWords: Record<Locale, typeof en> = { en, ar };

/** Said on the way back to a part of the preview, whatever the lesson (engine.ts). */
export const detourWords: Record<"tab" | "back" | "part.more" | "part.contact" | "part.look", Words> = {
  back: { en: "Tap Back.", ar: "اضغط «رجوع»." },
  "part.more": { en: "Tap Everything else.", ar: "اضغط «كل الباقي»." },
  "part.contact": { en: "Tap Phone and links.", ar: "اضغط «الأرقام والروابط»." },
  "part.look": { en: "Tap Page style and words.", ar: "اضغط «شكل الصفحة والكلام»." },
  tab: { en: "Tap this tab at the bottom.", ar: "اضغط على هذا التبويب بالأسفل." },
};

/** A save stopped by a box the page marked wrong (K-2), with the button named as it reads on that screen. */
export function wrongBoxWords(number: boolean, button?: string): { say: Words; short: Words } {
  return {
    say: {
      en: `Not saved. Fix this ${number ? "number" : "box"}, then ${button ? `press ${button}` : "save again"}.`,
      ar: `لم يتم الحفظ. صحّح ${number ? "هذا الرقم" : "هذه الخانة"}، ثم ${button ? `اضغط «${button}»` : "احفظ مرة أخرى"}.`,
    },
    short: { en: number ? "Fix the number" : "Fix the box", ar: number ? "صحّح الرقم" : "صحّح الخانة" },
  };
}

/** Puts the typed value or the item's name into a sentence. */
export const fill = (sentence: string, values: Record<string, string | number>) =>
  sentence.replace(/\{(\w+)\}/g, (whole, key: string) => key in values ? String(values[key]) : whole);

/** A typed price as the product list shows it. */
export const shownValue = (typed: string) => /^\d+(\.\d+)?$/.test(typed.trim()) ? Number(typed).toFixed(2) : typed.trim();

/** The Done sheet's title. `offline` and `later` are the host's own words: no topic may claim guests see it. A topic
 *  may replace only `later`, when part of what was saved already works (`done.later`), still without that claim. */
export function endingTitle(topic: Topic, outcome: State["outcome"], value: string | null, locale: Locale) {
  if (outcome === "offline") return hostWords[locale].offline;
  if (outcome === "other") return hostWords[locale].otherPublishes;
  if (outcome === "later") return topic.done?.later?.plain[locale] ?? hostWords[locale].savedOnly;
  // A lesson that saves nothing (connecting a phone) still ends with what is true now: its `saved` ending.
  const ending = topic.done?.[outcome ?? "saved"];
  if (!ending) return topic.title[locale];
  return fill((value === null ? ending.plain : ending.title)[locale], { value: value === null ? "" : shownValue(value) });
}

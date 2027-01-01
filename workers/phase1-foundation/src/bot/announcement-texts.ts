// Owns the words of posting, seeing and removing an announcement (announcement.ts), in Egyptian Arabic.
import { ANNOUNCEMENT_MAX_LENGTH } from "../domain/schedule-validation";
import { specialText } from "./special-menu-texts";
import { clock } from "./texts";

const short = (text: string, max: number) => text.length > max ? `${text.slice(0, max).trimEnd()}…` : text;
const quoted = (text: { ar: string; en: string }) => `«${short(text.ar || text.en, 120)}»`;

export const announcementWords = {
  quoted,
  label: (text: { ar: string; en: string }) => short((text.ar || text.en).replace(/\s+/g, " "), 40),
  what: "عايز إيه في الإعلانات؟",
  acts: { post: "إعلان جديد", show: "أشوف اللي موجود", remove: "أشيل إعلان" },

  write: `اكتب الإعلان زي ما عايز الناس تشوفه (لحد ${ANNOUNCEMENT_MAX_LENGTH} حرف).`,
  tooLong: `الإعلان طويل، وآخره ${ANNOUNCEMENT_MAX_LENGTH} حرف. ابعته أقصر.`,
  untilWhen: "يفضل على الصفحة لحد إمتى؟ اختار، أو اكتب يوم زي \"الخميس\" أو \"5/3\".",
  untilUnread: "مفهمتش اليوم. اختار، أو اكتب يوم لسه جاي زي \"الخميس\" أو \"5/3\".",
  today: "النهارده بس",
  tomorrow: "لحد بكرة",
  untilRemoved: "لحد ما تشيله",
  untilDay: (day: string, today: string) => day === today ? `لحد آخر النهارده (${specialText.day(day)})` : `لحد آخر يوم ${specialText.day(day)}`,
  untilTime: (day: string, minute: number) => `لحد الساعة ${clock(minute)}، ${specialText.day(day)}`,

  confirm: "الإعلان ده هيظهر على صفحتك:",
  ar: (text: string) => `عربي: ${text}`,
  en: (text: string) => `إنجليزي: ${text}`,
  missing: (language: "ar" | "en") => `مقدرتش أكتبه ${language === "ar" ? "بالعربي" : "بالإنجليزي"}، فكلامك هيظهر زي ما هو في اللغتين.`,
  ends: (end: string, alone: boolean) => `المدة: ${end}${alone ? "، وبيتشال لوحده" : ""}.`,
  replaces: (text: string) => `الصفحة بتعرض إعلان واحد بس، فده هيتشال ويظهر الجديد مكانه: ${text}`,
  covers: (text: string) => `الصفحة بتعرض إعلان واحد بس، فده هيستخبى لحد ما الجديد يخلص: ${text}`,
  draftWaits: "عندك إعلان متعدّل في التطبيق ولسه متنشرش، وهيتشال هو كمان.",
  ask: "أنشره؟",
  better: "اكتبهولي أحسن",
  mine: "رجّع كلامي",
  notBetter: "مقدرتش أكتبه أحسن دلوقتي، فده كلامك زي ما هو.",
  changedMeanwhile: "الإعلانات اتغيّرت بعد ما سألتك، فراجع تاني:",
  posted: (end: string) => `تمام، الإعلان على صفحتك ${end}.`,

  none: "مفيش إعلانات على صفحتك دلوقتي. ابعت مثلًا: \"نزل إعلان: ماتش النهارده على الشاشة\".",
  shown: "الإعلان اللي الناس شايفاه دلوقتي:",
  nothingShown: "مفيش إعلان ظاهر دلوقتي.",
  behind: "مستخبي وراه، وهيظهر لما ده يخلص:",
  waiting: "لسه هيظهر:",
  line: (text: string, end: string) => `• ${text}، ${end}`,
  from: (day: string, end: string) => `من ${specialText.day(day)} ${end}`,

  which: "أشيل أنهي إعلان؟",
  confirmRemove: (text: string) => `هشيل الإعلان ده من صفحتك:\n${text}`,
  thenShows: (text: string) => `وهيظهر مكانه: ${text}`,
  askRemove: "أشيله؟",
  removed: "تمام، شلت الإعلان.",
  undonePost: "رجّعت اللي فات: الإعلان الجديد اتشال.",
  undoneRemove: "رجّعت اللي فات: الإعلان رجع على صفحتك.",
  changedSince: "الإعلانات اتغيّرت أو وقت الإعلان خلص، فمش هرجّعه من غير ما تشوف. ابعت \"ايه الإعلانات\".",
  inApp: "التعديل ده كبير على البوت. اعمله من التطبيق.",
} as const;

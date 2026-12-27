// The words of the "voice" screen of the new setup (piece D), in both languages. Excludes the voices' own lines
// (voice-lines.ts).
import type { Locale } from "../../onboarding/types";

const en = {
  title: "How should we sound?", sub: "Tick one or two. Press the pencil to change words.", readySub: "Ready sentences with your name. Change any word.",
  reading: "Reading your posts. These sentences change when it is done.", closest: "Closest to your posts", write: "Write my page like this",
  change: (name: string) => `Change the words: ${name}`, own: "Write your own way", ownSub: "A few lines, the way you talk", yourWay: "Your way",
  chips: "More voices", two: "Two is the most. Untick one first.", none: "Tick a voice first, or press Skip for now.",
  oneOnly: (has: string, empty: string): string => `Your About text is in ${has} only. We keep it and leave ${empty} empty.`,
  useBoth: "Use the voice's words for both", bothSet: "Both languages will get the voice's words.", keepMine: "Keep my text",
  lineOnly: (has: string, empty: string): string => `Your bottom line is in ${has} only. We keep it and leave ${empty} empty.`,
  useBothLine: "Use the voice's line for both", bothLineSet: "Both languages will get the voice's line.", keepLine: "Keep my line",
  language: (name: string): string => `Guests see ${name} first`, other: (name: string): string => `${name} is one press away`,
  only: (name: string): string => `Guests see ${name} only`, onlySub: "Press to show both languages",
  languages: { ar: "Arabic", en: "English" }, languageTitle: "Language guests see",
  sheet: {
    ownHelp: "A few lines like you talk. They go on your page as you write them.",
    ownHelpReader: "A few lines like you talk. They go on your page as you write them, and we write your service cards the same way.",
    in: { ar: "In Arabic", en: "In English" }, optional: "You can leave one language empty.", use: "Use my way", done: "Done", first: "Use the first words again", close: "Close",
  },
};
export type VoiceCopy = typeof en;
const ar: VoiceCopy = {
  title: "كيف نتكلم باسمك؟", sub: "اختر واحدة أو اثنتين، واضغط القلم لتغيير الكلام.", readySub: "جمل جاهزة باسمك، وغيّر أي كلمة.",
  reading: "نقرأ منشوراتك. ستتغير هذه الجمل عند الانتهاء.", closest: "الأقرب لمنشوراتك", write: "اكتب صفحتي هكذا",
  change: (name) => `تغيير الكلام: ${name}`, own: "اكتب بطريقتك", ownSub: "بضعة أسطر كما تتكلم", yourWay: "طريقتك",
  chips: "أساليب أخرى", two: "يمكنك اختيار أسلوبين فقط. أزل أحدهما أولًا.", none: "اختر أسلوبًا أولًا، أو اضغط «تخطَّ الآن».",
  oneOnly: (has, empty) => `نبذتك مكتوبة ب${has} فقط. سنبقيها ونترك ${empty} فارغة.`,
  useBoth: "استخدم كلام الأسلوب في اللغتين", bothSet: "ستُكتب اللغتان بكلام الأسلوب.", keepMine: "احتفظ بنبذتي",
  lineOnly: (has, empty) => `سطرك أسفل الصفحة مكتوب ب${has} فقط. سنبقيه ونترك ${empty} فارغة.`,
  useBothLine: "استخدم سطر الأسلوب في اللغتين", bothLineSet: "ستُكتب اللغتان بسطر الأسلوب.", keepLine: "احتفظ بسطري",
  language: (name) => `يرى العملاء ${name} أولًا`, other: (name) => `و${name} بضغطة واحدة`,
  only: (name) => `يرى العملاء ${name} فقط`, onlySub: "اضغط لإظهار اللغتين",
  languages: { ar: "العربية", en: "الإنجليزية" }, languageTitle: "لغة العملاء",
  sheet: {
    ownHelp: "بضعة أسطر كما تتكلم، وتظهر في صفحتك كما تكتبها.",
    ownHelpReader: "بضعة أسطر كما تتكلم. تظهر في صفحتك كما تكتبها، ونكتب بطاقات خدماتك مثلها.",
    in: { ar: "بالعربية", en: "بالإنجليزية" }, optional: "يمكنك ترك إحدى اللغتين فارغة.", use: "استخدم طريقتي", done: "تم", first: "استخدم الكلمات الأولى", close: "إغلاق",
  },
};
export const voiceCopy = (locale: Locale): VoiceCopy => (locale === "ar" ? ar : en);

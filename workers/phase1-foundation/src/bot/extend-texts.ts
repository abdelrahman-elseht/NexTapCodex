// Owns the words of giving something that ends tomorrow another last day (extend.ts, extend-write.ts), in Egyptian Arabic.
import { clock } from "./texts";

/** `minute`: of the day it stops at, when that is not the end of the day. */
const last = (day: string, minute: number | null) => `${day}${minute ? ` الساعة ${clock(minute)}` : ""}`;

export const extendText = {
  button: (name: string) => `⏩ مدّد: ${name}`,
  last,
  howLong: (name: string, end: string) => `${name}\nآخر يوم: ${end}. تمدّده قد إيه؟`,
  ways: { week: "أسبوع كمان", month: "شهر كمان", none: "لحد ما أوقفه" },
  way: (words: string, until: string) => `${words} (لحد ${until})`,
  confirm: (name: string, old: string, next: string | null) => `${name}\nكان آخر يوم ${old}، و${next ? `هيبقى ${next}` : "هيفضل شغال لحد ما توقفه"}.\nأمدّد؟`,
  done: (name: string, next: string | null) => `تمام، مدّدت ${name}: ${next ? `آخر يوم ${next}` : "شغال لحد ما توقفه"}.`,
  undone: (old: string) => `رجّعت اللي فات: آخر يوم ${old} زي ما كان.`,
  gone: "ده مبقاش شغال: وقف أو اتمسح. فمفيش حاجة تتمدّد.",
  ended: (name: string, end: string) => `${name}\nخلص خلاص، كان آخر يوم ${end}. لو عايزه تاني اعمله من جديد.`,
  already: (name: string, end: string | null) => `${name}\nميعاده اتغيّر بعد الرسالة دي: ${end ? `آخر يوم دلوقتي ${end}` : "شغال لحد ما توقفه"}. فمغيّرتش حاجة.`,
  unpublished: "العرض ده فيه تعديل محفوظ في التطبيق ولسه متنشرش. انشره أو ارجع فيه من هناك الأول، وبعدها مدّده.",
  overlap: "فيه عرض تاني على نفس الصنف في الأيام الجديدة، فمينفعش يتمدّد. غيّر واحد فيهم من التطبيق.",
  images: "صور صفحتك أكتر من حد باقتك، فالعرض ما اتمدّدش. شيل صورة من التطبيق وجرّب تاني.",
  itemsGone: "صنف من العرض مبقاش موجود في المنيو، فالعرض ما اتمدّدش. عدّله من التطبيق.",
  inApp: "العرض ده مواعيده معمولة بطريقة مقدرش أمدّدها من هنا. مدّده من التطبيق.",
  changedSince: "ميعاده اتغيّر بعد كده، فمش هرجّعه من غير ما تشوفه. غيّره من التطبيق.",
  oldEndPassed: "الميعاد القديم عدّى خلاص، فمش هرجّعه. لو عايز توقف العرض، وقفه من التطبيق.",
} as const;

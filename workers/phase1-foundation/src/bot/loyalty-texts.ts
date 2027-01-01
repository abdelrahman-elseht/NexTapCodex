// Owns the words of seeing and changing the loyalty settings (loyalty.ts, loyalty-write.ts), in Egyptian Arabic.
import { counted } from "./texts";

const DAY = 1440, HOUR = 60;
const stamps = (n: number) => counted(n, "ختم واحد", "ختمين", "أختام", "ختم");

export const loyaltyText = {
  stamps,
  /** A wait between two stamps, in the largest unit that fits it whole. */
  gap: (minutes: number) => minutes === 0 ? "من غير انتظار" : minutes % DAY === 0 ? counted(minutes / DAY, "يوم", "يومين", "أيام", "يوم")
    : minutes % HOUR === 0 ? counted(minutes / HOUR, "ساعة", "ساعتين", "ساعات", "ساعة") : counted(minutes, "دقيقة", "دقيقتين", "دقايق", "دقيقة"),
  friends: { owner: "ختم واحد للي طلب بس", members: "ختم للي طلب ولكل واحد من صحابه كتب رقمه" },
  anyOrder: "أي طلب",
  prizeMost: (name: string, most: string) => `${name}، بحد أقصى ${most}`,
  /** A gift that is only words: staff give it at the counter. */
  prizeByStaff: (name: string) => `${name} (بيديها الكاشير)`,
  fields: { friends: "مين ياخد ختم في طلب الجروب", stamps: "الأختام المطلوبة للهدية", prize: "الهدية", gap: "الانتظار بين ختم والتاني", minimum: "أقل طلب ياخد ختم" },
  value: (field: string, value: string) => `• ${field}: ${value}`,
  change: (field: string, before: string, after: string) => `• ${field}: ${before} ← ${after}`,

  settings: (on: boolean) => `إعدادات اللويالتي (${on ? "شغالة" : "مقفولة دلوقتي"}):`,
  settingsHint: "عايز تغيّر حاجة؟ ابعتها، زي: \"خلي الأختام 5\" أو \"يوم بين كل ختم والتاني\".",
  confirm: "تعديل اللويالتي:",
  ask: "أعدّل؟",
  cardsLowered: "اللي معاه أختام مش هيخسرها: كارته على العدد القديم لحد أول ختم جديد، ولو عدّى العدد الجديد ياخد هديته مع الختم ده.",
  cardsRaised: "اللي معاه أختام مش هيخسرها: كارته على العدد القديم لحد أول ختم جديد، وبعدها يكمّل على العدد الجديد.",
  earnedStays: "اللي كسب هدية قبل كده هياخدها زي ما هي.",
  staysOff: "اللويالتي مقفولة دلوقتي وهتفضل مقفولة. التعديل هيتحفظ، وتشغيلها من التطبيق.",
  prizeLeftOut: "الهدية مش داخلة هنا: من هنا بعملها خصم % على الطلب كله بس، والباقي من التطبيق.",
  partLeftOut: "فيه رقم في رسالتك مفهمتوش، فمش داخل هنا. ابعته لوحده.",
  changedMeanwhile: "الإعدادات اتغيّرت من التطبيق بعد ما سألتك، فراجع تاني:",
  already: "مفيش حاجة تتغيّر، الإعدادات كده فعلًا:",
  done: (lines: string) => `تمام، عدّلت اللويالتي:\n${lines}`,
  undone: "رجّعت اللي فات: إعدادات اللويالتي زي ما كانت.",
  changedSince: "إعدادات اللويالتي اتغيّرت بعد كده، فمش هرجّعها من غير ما تشوفها. غيّرها بنفسك.",

  which: "عايز تغيّر إيه في اللويالتي؟",
  whichFriends: "لما جروب يطلب مع بعض، مين ياخد ختم؟",
  whichStamps: (least: number, most: number) => `الهدية بعد كام ختم؟ اختار أو اكتب رقم صحيح من ${least} لـ ${most}.`,
  whichPrize: (most: number) => `الهدية خصم كام في المية على الطلب؟ اختار أو اكتب رقم صحيح من 1 لـ ${most}. أي هدية تانية من التطبيق.`,
  whichGap: (most: string) => `قد إيه بين ختم والتاني لنفس العميل؟ اختار أو اكتب المدة، زي "6 ساعات". الحد الأقصى ${most}.`,
  whichMinimum: (most: string) => `الطلب يوصل لكام علشان ياخد ختم؟ اكتب المبلغ، لحد ${most}.`,

  notSetUp: "اللويالتي لسه متعملتش عندك. اعملها وشغّلها من التطبيق الأول، وبعدها أقدر أعدّلها من هنا.",
  notInPlan: "اللويالتي مش ضمن باقتك.",
  notOperating: "اللويالتي بتتعدّل من صفحة فرع، والبوت مربوط بالصفحة الرئيسية. اربطه بصفحة الفرع من التطبيق.",
  prizeInApp: "الهدية دي بتتعمل من التطبيق. من هنا أقدر أخلّي الهدية خصم % على الطلب كله، من غير شروط.",
  onOffInApp: "تشغيل اللويالتي وقفلها من التطبيق. من هنا بعدّل الإعدادات بس.",
  customerInApp: "أختام عميل معيّن بتتعدّل من التطبيق. من هنا بعدّل إعدادات اللويالتي بس.",
  otherInApp: "ده بيتعمل من التطبيق. من هنا أقدر أغيّر عدد الأختام، والهدية (خصم % على الطلب)، والانتظار بين ختم والتاني، وأقل طلب، وأختام الصحاب.",
} as const;

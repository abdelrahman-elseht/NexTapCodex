// Words of "What to do" in both languages.
import { arCount, enCount } from "@/apps/shared/plural";
import { dayNames, type Locale } from "../sales-copy";

const en = {
  title: "What to do now", rowUnder: "Steps that could bring more money.",
  early: "Not enough orders yet. We will not guess.", nothing: "Nothing to do right now.",
  aMonth: "a month", in30Days: "in 30 days", in4Weeks: "in 4 weeks", in45Days: "in 45 days",
  inWeeks: (n: number) => `In ${enCount(n, "week")}`, atOrders: (n: number) => `At ${n} orders`,
  // `worth` is the money as written ("EGP 90"), empty when the orders came with no price
  waitingLine: (n: number, worth: string) => `${enCount(n, "order")}${worth ? ` worth ${worth}` : ""} ${n === 1 ? "was" : "were"} not confirmed in the last 30 days.`,
  peak: (n: number, from: string, to: string) => `${n} of them came between ${from} and ${to}.`, seeOrders: "See these orders",
  stoppedTitle: "Customers who stopped",
  stoppedLine: (n: number, worth: string) => `${n === 1 ? "1 regular customer" : `${n} regular customers`} stopped ordering.${worth ? ` ${n === 1 ? "They" : "Together they"} used to pay about ${worth} a month.` : ""}`,
  message: "Message them",
  togetherTitle: "Ordered together",
  togetherLine: (n: number, item: string, partner: string, worth: string) =>
    `${enCount(n, "order")} in the last 30 days had ${item} and nothing else. If 1 in 10 of them adds ${partner}, that is ${worth} more.`,
  makeOffer: (item: string, partner: string) => `Make an offer: ${item} + ${partner}`,
  quietTitle: "Quiet hours",
  quietLine: (day: number, from: string, to: string, worth: string) => `${dayNames.en.long[day]} ${from} to ${to} sells about ${worth} a month less than other days at the same hours.`,
  dayOffer: (day: number) => `Make an offer for ${dayNames.en.long[day]}`,
  neverTitle: "Never confirmed", table: (t: string) => `Table ${t}`, delivery: "Delivery", pickup: "Pickup",
  showing: (shown: number, all: number) => `The newest ${shown} of ${all}.`,
  yourMessage: "Your message (tap to change)", defaultMessage: "We miss you! Come and see us this week.",
  lastOrder: (days: number) => `Last order ${enCount(days, "day")} ago`, send: "Send on WhatsApp", sent: "Sent", skip: "Don't message",
  skipped: (n: number) => `Skipped on this phone: ${n}`, showAgain: "Show again", noOne: "No one to message.",
  oneAtATime: "Opens WhatsApp for one person at a time. Free.",
  failed: "Couldn't load this.", retry: "Try again",
  daysMissing: (days: string) => `Couldn't load the orders of ${days}. Something may be missing here.`,
  busyTitle: "Busy hours",
  busyLine: (day: number, from: string, to: string, n: number, item: string) => `${dayNames.en.long[day]} ${from} to ${to} is your busy time: you usually sell ${n} × ${item} then.`,
  seeBusy: "See what sells then", busyPage: "What usually sells then",
  busyWhen: (day: number, from: string, to: string) => `${dayNames.en.long[day]} ${from} to ${to}, on a usual day of the last 4 weeks.`,
  fallingTitle: "Items selling less", openItem: "Open the item",
  fallingLine: (item: string, before: number, now: number, worth: string) => `${item} sold ${now} in the last 4 weeks, down from ${before} in the 4 before: ${worth} less.`,
  priceTitle: "A small price step",
  priceLine: (step: string, item: string, worth: string) => `${step} more on ${item} would bring about ${worth} more a month, if sales stay the same.`,
  slowTitle: "Slow hours", addPhone: "Add a phone",
  slowLine: (from: string, to: string, minutes: number, cancelled: number, worth: string) =>
    `From ${from} to ${to}, confirmed orders usually waited ${enCount(minutes, "minute")}. In the last 30 days guests cancelled ${enCount(cancelled, "order")} of those hours${worth ? `, worth ${worth}` : ""}.`,
  onceTitle: "Ordered only once",
  onceLine: (n: number, worth: string) => `${enCount(n, "person", "people")} ordered once in the last 45 days and not again in 2 weeks.${worth ? ` Those orders came to ${worth}.` : ""}`,
  offerLine: (name: string, uses: number) => `Your offer “${name}” was ${uses === 0 ? "not used" : uses === 1 ? "used once" : `used ${uses} times`} in the last 30 days.`,
  changeOffer: "Change or stop it",
  unsoldTitle: "Items not selling", seeThem: "See them", unsoldNote: "A newly added item can be in this list.",
  unsoldLine: (n: number) => `${enCount(n, "item")} did not sell in the last 30 days.`,
  more: (n: number) => `More (${n})`, less: "Less",
};
// Arabic money ends with its own full stop ("ج.م."), so a sentence that ends in money takes no second one.
const stop = (sentence: string) => sentence.replace(/(\.\u200f?)\.$/, "$1");
const orders = (n: number) => arCount(n, ["طلب واحد", "طلبان", "طلبات", "طلبًا"]);
const ar: typeof en = {
  title: "ماذا تفعل الآن", rowUnder: "خطوات قد تزيد مبيعاتك.",
  early: "لا توجد طلبات كافية بعد. لن نخمّن.", nothing: "لا يوجد شيء مطلوب الآن.",
  aMonth: "في الشهر", in30Days: "خلال 30 يومًا", in4Weeks: "خلال 4 أسابيع", in45Days: "خلال 45 يومًا",
  inWeeks: (n) => `بعد ${arCount(n, ["أسبوع", "أسبوعين", "أسابيع", "أسبوعًا"])}`, atOrders: (n) => `بعد ${n} طلب`,
  waitingLine: (n, worth) => {
    const value = worth ? ` بقيمة ${worth}` : "";
    return `${arCount(n, [`طلب واحد${value} لم يتم تأكيده`, `طلبان${value} لم يتم تأكيدهما`, `طلبات${value} لم يتم تأكيدها`, `طلبًا${value} لم يتم تأكيدها`])} في آخر 30 يومًا.`;
  },
  peak: (n, from, to) => `${n} منها بين ${from} و${to}.`, seeOrders: "شاهد هذه الطلبات",
  stoppedTitle: "عملاء توقفوا",
  stoppedLine: (n, worth) => arCount(n, ["عميل دائم واحد توقف عن الطلب.", "عميلان دائمان توقفا عن الطلب.", "عملاء دائمين توقفوا عن الطلب.", "عميلًا دائمًا توقفوا عن الطلب."])
    + (worth ? ` ${n === 1 ? "كان يدفع" : n === 2 ? "كانا يدفعان معًا" : "كانوا يدفعون معًا"} نحو ${worth} في الشهر.` : ""),
  message: "أرسل لهم رسالة",
  togetherTitle: "ما يُطلب معًا",
  togetherLine: (n, item, partner, worth) => stop(`${orders(n)} في آخر 30 يومًا فيها ${item} فقط. لو أضاف 1 من كل 10 منها ${partner}، يزيد دخلك ${worth}.`),
  makeOffer: (item, partner) => `أنشئ عرضًا: ${item} مع ${partner}`,
  quietTitle: "الساعات الهادئة",
  quietLine: (day, from, to, worth) => `يوم ${dayNames.ar.long[day]} من ${from} إلى ${to} تبيع أقل من باقي الأيام في نفس الساعات بنحو ${worth} في الشهر.`,
  dayOffer: (day) => `أنشئ عرضًا ليوم ${dayNames.ar.long[day]}`,
  neverTitle: "طلبات لم تُؤكد", table: (t) => `طاولة ${t}`, delivery: "توصيل", pickup: "استلام",
  showing: (shown, all) => `أحدث ${shown} من ${all}.`,
  yourMessage: "رسالتك (اضغط للتغيير)", defaultMessage: "اشتقنا إليك! مرّ علينا هذا الأسبوع.",
  lastOrder: (days) => `آخر طلب قبل ${arCount(days, ["يوم واحد", "يومين", "أيام", "يومًا"])}`, send: "أرسل عبر واتساب", sent: "أُرسلت", skip: "لا تراسله",
  skipped: (n) => `تم تخطيهم على هذا الهاتف: ${n}`, showAgain: "أظهرهم مرة أخرى", noOne: "لا يوجد من تراسله.",
  oneAtATime: "يفتح واتساب لشخص واحد في كل مرة. مجانًا.",
  failed: "تعذّر التحميل.", retry: "أعد المحاولة",
  daysMissing: (days) => `تعذّر تحميل طلبات ${days}. قد ينقص شيء هنا.`,
  busyTitle: "ساعات الزحام",
  busyLine: (day, from, to, n, item) => `يوم ${dayNames.ar.long[day]} من ${from} إلى ${to} وقت الزحام: تبيع فيه عادةً ${n} × ${item}.`,
  seeBusy: "شاهد ما يُباع وقتها", busyPage: "ما يُباع عادةً وقتها",
  busyWhen: (day, from, to) => `يوم ${dayNames.ar.long[day]} من ${from} إلى ${to}، في يوم معتاد من آخر 4 أسابيع.`,
  fallingTitle: "أصناف تراجعت", openItem: "افتح الصنف",
  fallingLine: (item, before, now, worth) => stop(`${item}: بِيع منه ${now} في آخر 4 أسابيع، مقابل ${before} في الأربعة التي قبلها: أقل بمبلغ ${worth}.`),
  priceTitle: "زيادة سعر صغيرة",
  priceLine: (step, item, worth) => `زيادة ${step} على ${item} تزيد دخلك بنحو ${worth} في الشهر، إذا ظلت المبيعات كما هي.`,
  slowTitle: "ساعات الانتظار", addPhone: "أضف هاتفًا",
  slowLine: (from, to, minutes, cancelled, worth) => stop(`من ${from} إلى ${to} تنتظر الطلبات المؤكدة عادةً ${arCount(minutes, ["دقيقة واحدة", "دقيقتين", "دقائق", "دقيقة"])}. وفي آخر 30 يومًا ألغى العملاء ${arCount(cancelled, ["طلبًا واحدًا", "طلبين", "طلبات", "طلبًا"])} في هذه الساعات${worth ? `، بقيمة ${worth}` : ""}.`),
  onceTitle: "طلبوا مرة واحدة",
  onceLine: (n, worth) => stop(arCount(n, ["شخص واحد طلب مرة في آخر 45 يومًا ولم يطلب منذ أسبوعين.", "شخصان طلبا مرة واحدة في آخر 45 يومًا ولم يطلبا منذ أسبوعين.",
    "أشخاص طلبوا مرة واحدة في آخر 45 يومًا ولم يطلبوا منذ أسبوعين.", "شخصًا طلبوا مرة واحدة في آخر 45 يومًا ولم يطلبوا منذ أسبوعين."]) + (worth ? ` قيمة طلباتهم ${worth}.` : "")),
  offerLine: (name, uses) => uses === 0 ? `لم يُستخدم عرضك «${name}» في آخر 30 يومًا.`
    : `استُخدم عرضك «${name}» ${arCount(uses, ["مرة واحدة", "مرتين", "مرات", "مرة"])} في آخر 30 يومًا.`,
  changeOffer: "عدّله أو أوقفه",
  unsoldTitle: "أصناف لا تُباع", seeThem: "شاهدها", unsoldNote: "قد تظهر في القائمة أصناف أُضيفت حديثًا.",
  unsoldLine: (n) => arCount(n, ["صنف واحد لم يُبع في آخر 30 يومًا.", "صنفان لم يُباعا في آخر 30 يومًا.", "أصناف لم تُبع في آخر 30 يومًا.", "صنفًا لم يُبع في آخر 30 يومًا."]),
  more: (n) => `المزيد (${n})`, less: "أقل",
};
export type AdviceCopy = typeof en;
export const adviceCopy: Record<Locale, AdviceCopy> = { en, ar };

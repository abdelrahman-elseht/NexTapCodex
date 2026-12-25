// Words of "What to do" in both languages.
import { arCount, enCount } from "@/apps/shared/plural";
import { dayNames, type Locale } from "../sales-copy";

const en = {
  title: "What to do now", rowUnder: "Steps that could bring more money.",
  early: "Not enough orders yet. We will not guess.", nothing: "Nothing to do right now.",
  aMonth: "a month", soFar: "so far",
  inWeeks: (n: number) => `In ${enCount(n, "week")}`, atOrders: (n: number) => `At ${n} orders`,
  waitingLine: (n: number) => n === 1 ? "1 order was never confirmed." : `${n} orders were never confirmed.`,
  peak: (n: number, from: string, to: string) => `${n} of them came between ${from} and ${to}.`, seeOrders: "See these orders",
  stoppedTitle: "Customers who stopped",
  stoppedLine: (n: number) => n === 1 ? "1 regular customer stopped ordering. This is what they used to pay." : `${n} regular customers stopped ordering. This is what they used to pay.`,
  message: "Message them",
  togetherTitle: "Ordered together",
  togetherLine: (n: number, item: string, partner: string) => `${enCount(n, "order")} had ${item} and nothing else. If 1 in 10 adds ${partner}, you gain this.`,
  makeOffer: (item: string, partner: string) => `Make an offer: ${item} + ${partner}`,
  quietTitle: "Quiet hours",
  quietLine: (day: number, from: string, to: string) => `${dayNames.en.long[day]} ${from} to ${to} sells less than other days at the same hours.`,
  dayOffer: (day: number) => `Make an offer for ${dayNames.en.long[day]}`,
  neverTitle: "Never confirmed", table: (t: string) => `Table ${t}`, delivery: "Delivery", pickup: "Pickup",
  showing: (shown: number, all: number) => `The newest ${shown} of ${all}.`,
  yourMessage: "Your message (tap to change)", defaultMessage: "We miss you! Come and see us this week.",
  lastOrder: (days: number) => `Last order ${enCount(days, "day")} ago`, send: "Send on WhatsApp", sent: "Sent", skip: "Don't message",
  skipped: (n: number) => `Skipped on this phone: ${n}`, showAgain: "Show again", noOne: "No one to message.",
  oneAtATime: "Opens WhatsApp for one person at a time. Free.",
  failed: "Couldn't load this.", retry: "Try again",
  daysMissing: (days: string) => `Couldn't load the orders of ${days}. Something may be missing here.`,
};
const orders = (n: number) => arCount(n, ["طلب واحد", "طلبان", "طلبات", "طلبًا"]);
const ar: typeof en = {
  title: "ماذا تفعل الآن", rowUnder: "خطوات قد تزيد مبيعاتك.",
  early: "لا توجد طلبات كافية بعد. لن نخمّن.", nothing: "لا يوجد شيء مطلوب الآن.",
  aMonth: "في الشهر", soFar: "حتى الآن",
  inWeeks: (n) => `بعد ${arCount(n, ["أسبوع", "أسبوعين", "أسابيع", "أسبوعًا"])}`, atOrders: (n) => `بعد ${n} طلب`,
  waitingLine: (n) => arCount(n, ["طلب واحد لم يتم تأكيده.", "طلبان لم يتم تأكيدهما.", "طلبات لم يتم تأكيدها.", "طلبًا لم يتم تأكيدها."]),
  peak: (n, from, to) => `${n} منها بين ${from} و${to}.`, seeOrders: "شاهد هذه الطلبات",
  stoppedTitle: "عملاء توقفوا",
  stoppedLine: (n) => arCount(n, ["عميل دائم واحد توقف عن الطلب. هذا ما كان يدفعه.", "عميلان دائمان توقفا عن الطلب. هذا ما كانا يدفعانه.",
    "عملاء دائمين توقفوا عن الطلب. هذا ما كانوا يدفعونه.", "عميلًا دائمًا توقفوا عن الطلب. هذا ما كانوا يدفعونه."]),
  message: "أرسل لهم رسالة",
  togetherTitle: "ما يُطلب معًا",
  togetherLine: (n, item, partner) => `${orders(n)} فيها ${item} فقط. لو أضاف 1 من كل 10 ${partner}، تكسب هذا المبلغ.`,
  makeOffer: (item, partner) => `أنشئ عرضًا: ${item} مع ${partner}`,
  quietTitle: "الساعات الهادئة",
  quietLine: (day, from, to) => `${dayNames.ar.long[day]} من ${from} إلى ${to} تبيع أقل من باقي الأيام في نفس الساعات.`,
  dayOffer: (day) => `أنشئ عرضًا ليوم ${dayNames.ar.long[day]}`,
  neverTitle: "طلبات لم تُؤكد", table: (t) => `طاولة ${t}`, delivery: "توصيل", pickup: "استلام",
  showing: (shown, all) => `أحدث ${shown} من ${all}.`,
  yourMessage: "رسالتك (اضغط للتغيير)", defaultMessage: "اشتقنا إليك! مرّ علينا هذا الأسبوع.",
  lastOrder: (days) => `آخر طلب قبل ${arCount(days, ["يوم واحد", "يومين", "أيام", "يومًا"])}`, send: "أرسل عبر واتساب", sent: "أُرسلت", skip: "لا تراسله",
  skipped: (n) => `تم تخطيهم على هذا الهاتف: ${n}`, showAgain: "أظهرهم مرة أخرى", noOne: "لا يوجد من تراسله.",
  oneAtATime: "يفتح واتساب لشخص واحد في كل مرة. مجانًا.",
  failed: "تعذّر التحميل.", retry: "أعد المحاولة",
  daysMissing: (days) => `تعذّر تحميل طلبات ${days}. قد ينقص شيء هنا.`,
};
export type AdviceCopy = typeof en;
export const adviceCopy: Record<Locale, AdviceCopy> = { en, ar };

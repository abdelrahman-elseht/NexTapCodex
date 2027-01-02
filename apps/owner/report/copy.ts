// Owns the report page's own words in English and formal Arabic, and how it writes numbers: always 1 2 3, in Arabic too, as the
// hours and counts beside the money are. Words it shares with Sales come from ../order-history/sales-copy.ts.
import { arCount, enCount } from "@/apps/shared/plural";
import { addDays, weekdayOf } from "../order-history/sales";
import { amounts, dayNames, hour, longDate, type Locale } from "../order-history/sales-copy";
import { money } from "../order-history/sales-money";

/** Arabic digits and their separators as 1,234.5. */
export const digits = (text: string) => text.replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x660)).replaceAll("٬", ",").replaceAll("٫", ".");
export const cash = (minor: number, currency: string, locale: Locale, signed = false) => digits(money(minor, currency, locale, signed));
export const sums = (value: Record<string, number>, currency: string, locale: Locale) => digits(amounts(value, currency, locale));
export const date = (day: string, locale: Locale) => digits(longDate(day, locale));
export const dayTitle = (day: string, today: string, locale: Locale) => {
  const name = `${dayNames[locale].long[weekdayOf(day)]} ${date(day, locale)}`;
  return day === today ? `${locale === "ar" ? "اليوم،" : "Today,"} ${name}` : name;
};
export const rangeTitle = (days: "7" | "30", today: string, locale: Locale) =>
  `${date(addDays(today, 1 - Number(days)), locale)} ${locale === "ar" ? "إلى" : "to"} ${date(today, locale)}`;

const minutesOf = (seconds: number) => Math.max(1, Math.floor(seconds / 60));
type Peak = { from: number; to: number };

const en = {
  title: "Report", day: "Day", days7: "7 days", days30: "30 days", which: "Which days", before: "The day before", after: "The day after",
  other: "العربية", otherName: "اعرض الصفحة بالعربية",
  orders: (n: number) => enCount(n, "order"),
  change: (up: boolean, day: number, soFar: boolean) => `${up ? "more" : "less"} than the ${dayNames.en.long[day]} before${soFar ? ", at this hour" : ""}`,
  same: (day: number) => `About the same as the ${dayNames.en.long[day]} before`,
  noPrices: "The prices of this day were not saved, so its money is not here.",
  noOrders: "No orders came on this day.", noOrdersRange: "No orders came in these days.",
  sales: "Sales", lost: "Lost orders", late: "Late orders", hours: "Busy and quiet hours",
  lostTab: "Lost", lateTab: "Late", hoursTab: "Busiest",
  sold: (name: string) => `${name} sold most`, nothing: "Nothing was sold.", noItems: "The items of this day were not saved.",
  best: "Sold most", unsold: (names: string, more: number) => `Not sold: ${names}${more ? ` and ${more} more` : ""}`,
  pressDay: "Press a day to open it", pressBar: "Press a day to see its money",
  noneLost: "No order was lost.", noneLate: (n: number) => `No order waited more than ${enCount(n, "minute")}.`,
  cancelled: "Cancelled", waiting: "Not answered", worth: (value: string) => `worth ${value}`,
  lostAnswer: (n: number, value: string) => `${enCount(n, "order")} lost${value ? `, worth ${value}` : ""}.`,
  lateAnswer: (n: number, minutes: number) => `${enCount(n, "order")} waited more than ${enCount(minutes, "minute")} for an answer.`,
  lateOver: (minutes: number) => `More than ${enCount(minutes, "minute")} for an answer`,
  peak: ({ from, to }: Peak, n: number, all: number) => from === to ? (all === 1 ? `At ${hour(from, "en")}` : `All after ${hour(from, "en")}`)
    : n === all ? `All from ${hour(from, "en")} to ${hour(to, "en")}` : `Most from ${hour(from, "en")} to ${hour(to, "en")}`,
  spread: "At different hours",
  longest: "Longest waits", wait: (seconds: number) => `${minutesOf(seconds)} min`, longestWait: (seconds: number) => `longest ${minutesOf(seconds)} min`,
  table: (name: string) => `Table ${name}`, delivery: "Delivery", pickup: "Pickup",
  notTimed: "The times of these orders were not kept.",
  busiest: (at: string) => `Busiest at ${at}`, busiestShort: "busiest",
  quiet: (list: string, more: number) => `No orders ${list}${more ? `, and ${more} more` : ""}`, stretch: (from: string, to: string) => `${from} to ${to}`,
  noQuiet: "An order came in every hour",
  atHour: (at: string, orders: number) => `${at}: ${enCount(orders, "order")}`, lateThen: (n: number) => `${n} late`, lostThen: (n: number) => `${n} lost`,
  keyOrders: "Confirmed orders", keyLate: "Late", keyLost: "Lost", keyQuiet: "No orders", drawing: "Orders of each hour",
  todo: "What to do", todoFirst: "Do this first",
  span: { once: "from the last 45 days", stopped: "from the last 45 days", falling: "from the last 8 weeks", quiet: "from the last 4 weeks", busy: "from the last 4 weeks", other: "from the last 30 days" },
  loading: "Loading your report", failed: "Couldn't load your report.", failedHelp: "Check your internet, then try again.", retry: "Try again",
  expired: "This report was open for too long.", expiredHelp: "Open the report again from Telegram.",
  denied: "You can't see this report yet.", deniedHelp: "Link this Telegram from the NexTap app, or ask the café's owner to let you see the sales.", openApp: "Open NexTap",
  closed: "This page takes no orders.", closedHelp: "So there is no sales report for it.",
  busy: "You opened this too many times.", busyHelp: "Try again in a minute.",
  outside: "Open this page from the bot in Telegram.", outsideHelp: "Your report shows only there.",
};
export type ReportCopy = typeof en;

const PREVIOUS = ["الأحد السابق", "الاثنين السابق", "الثلاثاء السابق", "الأربعاء السابق", "الخميس السابق", "الجمعة السابقة", "السبت السابق"];
const orders = (n: number) => arCount(n, ["طلب واحد", "طلبان", "طلبات", "طلبًا"]);
const minutes = (n: number) => arCount(n, ["دقيقة واحدة", "دقيقتين", "دقائق", "دقيقة"]);
// Arabic money ends with its own full stop ("ج.م."), so a sentence that ends in money takes no second one.
const stop = (sentence: string) => sentence.replace(/(\.\u200f?)\.$/, "$1");
const ar: ReportCopy = {
  title: "التقرير", day: "يوم", days7: "7 أيام", days30: "30 يومًا", which: "الأيام", before: "اليوم السابق", after: "اليوم التالي",
  other: "English", otherName: "Show this page in English",
  orders,
  change: (up, day, soFar) => `${up ? "أكثر" : "أقل"} من ${PREVIOUS[day]}${soFar ? " حتى هذه الساعة" : ""}`,
  same: (day) => `تقريبًا مثل ${PREVIOUS[day]}`,
  noPrices: "أسعار هذا اليوم لم تُحفظ، لذلك لا يظهر مبلغه.",
  noOrders: "لم تصل طلبات في هذا اليوم.", noOrdersRange: "لم تصل طلبات في هذه الأيام.",
  sales: "المبيعات", lost: "الطلبات الضائعة", late: "الطلبات المتأخرة", hours: "ساعات الزحام والهدوء",
  lostTab: "ضائعة", lateTab: "متأخرة", hoursTab: "الزحام",
  sold: (name) => `الأكثر بيعًا: ${name}`, nothing: "لم يُبَع شيء.", noItems: "أصناف هذا اليوم لم تُحفظ.",
  best: "الأكثر بيعًا", unsold: (names, more) => `لم يُبَع: ${names}${more ? ` و${more} أخرى` : ""}`,
  pressDay: "اضغط على يوم لفتحه", pressBar: "اضغط على يوم لترى مبلغه",
  noneLost: "لم يضِع أي طلب.", noneLate: (n) => `لم ينتظر أي طلب أكثر من ${minutes(n)}.`,
  cancelled: "ملغاة", waiting: "بلا رد", worth: (value) => `بقيمة ${value}`,
  lostAnswer: (n, value) => stop(`${arCount(n, ["ضاع طلب واحد", "ضاع طلبان", "طلبات ضاعت", "طلبًا ضاعت"])}${value ? `، بقيمة ${value}` : ""}.`),
  lateAnswer: (n, late) => `${arCount(n, ["طلب واحد انتظر", "طلبان انتظرا", "طلبات انتظرت", "طلبًا انتظرت"])} الرد أكثر من ${minutes(late)}.`,
  lateOver: (late) => `انتظرت الرد أكثر من ${minutes(late)}`,
  peak: ({ from, to }, n, all) => from === to ? (all === 1 ? `الساعة ${hour(from, "ar")}` : `كلها بعد ${hour(from, "ar")}`)
    : `${n === all ? "كلها" : "أغلبها"} من ${hour(from, "ar")} إلى ${hour(to, "ar")}`,
  spread: "في ساعات متفرقة",
  longest: "أطول انتظار", wait: (seconds) => `${minutesOf(seconds)} د`, longestWait: (seconds) => `الأطول ${minutesOf(seconds)} د`,
  table: (name) => `طاولة ${name}`, delivery: "توصيل", pickup: "استلام",
  notTimed: "أوقات هذه الطلبات لم تُحفظ.",
  busiest: (at) => `أكثر الزحام الساعة ${at}`, busiestShort: "الذروة",
  quiet: (list, more) => `بلا طلبات ${list}${more ? " وغيرها" : ""}`, stretch: (from, to) => `من ${from} إلى ${to}`,
  noQuiet: "وصلت طلبات في كل ساعة",
  atHour: (at, n) => `الساعة ${at}: ${orders(n)}`, lateThen: (n) => `${n} متأخرة`, lostThen: (n) => `${n} ضائعة`,
  keyOrders: "طلبات مؤكدة", keyLate: "متأخرة", keyLost: "ضائعة", keyQuiet: "بلا طلبات", drawing: "طلبات كل ساعة",
  todo: "ماذا تفعل", todoFirst: "ابدأ بهذا",
  span: { once: "من آخر 45 يومًا", stopped: "من آخر 45 يومًا", falling: "من آخر 8 أسابيع", quiet: "من آخر 4 أسابيع", busy: "من آخر 4 أسابيع", other: "من آخر 30 يومًا" },
  loading: "جارٍ تحميل التقرير", failed: "تعذّر تحميل التقرير.", failedHelp: "تأكد من الإنترنت ثم أعد المحاولة.", retry: "أعد المحاولة",
  expired: "ظل هذا التقرير مفتوحًا مدة طويلة.", expiredHelp: "افتح التقرير مرة أخرى من تيليجرام.",
  denied: "لا يمكنك رؤية هذا التقرير بعد.", deniedHelp: "اربط حساب تيليجرام هذا من تطبيق NexTap، أو اطلب من صاحب المقهى السماح لك برؤية المبيعات.", openApp: "افتح NexTap",
  closed: "هذه الصفحة لا تستقبل طلبات.", closedHelp: "لذلك لا يوجد لها تقرير مبيعات.",
  busy: "فتحت التقرير مرات كثيرة.", busyHelp: "حاول مرة أخرى بعد دقيقة.",
  outside: "افتح هذه الصفحة من البوت في تيليجرام.", outsideHelp: "تقريرك يظهر هناك فقط.",
};
export const reportCopy: Record<Locale, ReportCopy> = { en, ar };

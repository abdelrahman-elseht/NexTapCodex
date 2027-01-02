// Owns the report page's own words in English and formal Arabic, and how it writes numbers: always 1 2 3, in Arabic too, as the
// hours and counts beside the money are. Words it shares with Sales come from ../order-history/sales-copy.ts.
import { arCount, enCount } from "@/apps/shared/plural";
import { addDays, weekdayOf } from "../order-history/sales";
import { amounts, dayNames, longDate, type Locale } from "../order-history/sales-copy";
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

const en = {
  title: "Report", day: "Day", days7: "7 days", days30: "30 days", which: "Which days", before: "The day before", after: "The day after",
  tooOld: "That day is too old to show here. This is yesterday.",
  other: "العربية", otherName: "اعرض الصفحة بالعربية",
  orders: (n: number) => enCount(n, "order"),
  change: (up: boolean, day: number, soFar: boolean) => `${up ? "more" : "less"} than the ${dayNames.en.long[day]} before${soFar ? ", at this hour" : ""}`,
  same: (day: number) => `About the same as the ${dayNames.en.long[day]} before`,
  noPrices: "The prices of this day were not saved, so its money is not here.",
  empty: { range: "No orders came in these days.", today: "No orders yet today.", closed: "You were closed on this day.", none: "No orders came on this day." },
  closedDay: "Your opening hours say closed, and no order came.", openDay: (hours: number) => `You were open ${enCount(hours, "hour")}. Check that your page takes orders.`,
  newCafe: "No orders yet.", newCafeHelp: "Your report fills up by itself. You will see here:",
  newCafeRows: [["With your first order", "The money of the day, and what sold most"], ["The same day", "Orders you lost, and orders that waited too long"], ["After a week", "Better or worse than the week before"], ["After a few weeks", "What to do to sell more"]],
  pending: (n: number, value: string) => `${enCount(n, "order is", "orders are")} waiting for an answer now${value ? `, worth ${value}` : ""}.`,
  pendingTip: "Tell the cashier to answer now.", pendingSee: "See today's orders",
  today: "Today", tomorrow: "Tomorrow",
  booked: (n: number, at: string, value: string) => `${n === 1 ? `1 booked order at ${at}` : `${n} booked orders, the first at ${at}`}${value ? `, worth ${value}` : ""}`,
  ending: (names: readonly string[]) => `Last day of ${names.map((name) => `“${name}”`).join(" and ")}`,
  soldOut: "Sold out 2 days in a row",
  offers: "Offers and gifts", how: "How people ordered", gifts: "Gifts", off: (value: string) => `${value} off`,
  used: (n: number, value: string) => `${enCount(n, "time")}${value ? `, ${value} off` : ""}`, meals: "Meal offers, and what they sold for", mealsSold: (n: number) => `${enCount(n, "meal")} sold`,
  mostBy: (name: string, n: number, all: number) => `${name}, ${n} of ${all}`,
  usual: (seconds: number) => `You usually answered in ${seconds < 60 ? "under 1 minute" : enCount(Math.round(seconds / 60), "minute")}.`,
  tabs: "Topics", sales: "Sales", lost: "Lost", late: "Late", hours: "Busiest",
  noItems: "The items of this day were not saved.",
  best: "Sold most", unsold: (names: string, more: number) => `Not sold: ${names}${more ? ` and ${more} more` : ""}`,
  pressDay: "Press a day to open it", pressBar: "Press a day to see its money",
  noneLost: "No order was lost.", noneLate: (n: number) => `No order waited more than ${enCount(n, "minute")}.`,
  cancelled: "Cancelled", waiting: "Not answered",
  lostAnswer: (n: number, value: string) => `${enCount(n, "order")} lost${value ? `, worth ${value}` : ""}.`,
  lateAnswer: (n: number, minutes: number) => `${enCount(n, "order")} waited more than ${enCount(minutes, "minute")} for an answer.`,
  longest: "Longest waits", wait: (seconds: number) => `${minutesOf(seconds)} min`,
  table: (name: string) => `Table ${name}`, delivery: "Delivery", pickup: "Pickup",
  notTimed: "The times of these orders were not kept.",
  quiet: (list: string, more: number) => `No orders ${list}${more ? `, and ${more} more` : ""}`, stretch: (from: string, to: string) => `${from} to ${to}`,
  noQuiet: "An order came in every hour",
  atHour: (at: string, orders: number) => `${at}: ${enCount(orders, "order")}`, lateThen: (n: number) => `${n} late`, lostThen: (n: number) => `${n} lost`,
  keyOrders: "Confirmed orders", keyLate: "Late", keyLost: "Lost", keyQuiet: "No orders", drawing: "Orders of each hour",
  todo: "What to do", todoFirst: "Do this first",
  span: { once: "from the last 45 days", stopped: "from the last 45 days", falling: "from the last 8 weeks", quiet: "from the last 4 weeks", busy: "from the last 4 weeks", other: "from the last 30 days" },
  loading: "Loading your report", failed: "Couldn't load your report.", failedHelp: "The problem is on our side. Try again in a minute.", retry: "Try again",
  offline: "There is no internet.", offlineHelp: "Check the phone's Wi-Fi or data, then try again.",
  expired: "This report was open for too long.", expiredHelp: "Open the report again from Telegram.",
  denied: "You can't see this report yet.", deniedHelp: "Link this Telegram from the NexTap app, or ask the owner to let you see the sales.", openApp: "Open NexTap",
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
  tooOld: "ذلك اليوم قديم ولا يمكن عرضه هنا. هذا تقرير أمس.",
  other: "English", otherName: "Show this page in English",
  orders,
  change: (up, day, soFar) => `${up ? "أكثر" : "أقل"} من ${PREVIOUS[day]}${soFar ? " حتى هذه الساعة" : ""}`,
  same: (day) => `تقريبًا مثل ${PREVIOUS[day]}`,
  noPrices: "أسعار هذا اليوم لم تُحفظ، لذلك لا يظهر مبلغه.",
  empty: { range: "لم تصل طلبات في هذه الأيام.", today: "لم تصل طلبات اليوم حتى الآن.", closed: "كان المكان مغلقًا في هذا اليوم.", none: "لم تصل طلبات في هذا اليوم." },
  closedDay: "هكذا تقول مواعيد العمل، ولم يصل أي طلب.", openDay: (hours) => `كان المكان مفتوحًا ${arCount(hours, ["ساعة واحدة", "ساعتين", "ساعات", "ساعة"])}. تأكد أن صفحتك تستقبل الطلبات.`,
  newCafe: "لا توجد طلبات بعد.", newCafeHelp: "يمتلئ تقريرك وحده، وسترى هنا:",
  newCafeRows: [["مع أول طلب", "مبلغ اليوم، والأكثر بيعًا"], ["في اليوم نفسه", "الطلبات الضائعة، والطلبات التي انتظرت كثيرًا"], ["بعد أسبوع", "هل كان اليوم أفضل من الأسبوع السابق"], ["بعد عدة أسابيع", "ماذا تفعل لتبيع أكثر"]],
  pending: (n, value) => stop(`${arCount(n, ["طلب واحد ينتظر", "طلبان ينتظران", "طلبات تنتظر", "طلبًا تنتظر"])} الرد الآن${value ? `، بقيمة ${value}` : ""}.`),
  pendingTip: "اطلب من الكاشير الرد الآن.", pendingSee: "شاهد طلبات اليوم",
  today: "اليوم", tomorrow: "غدًا",
  booked: (n, at, value) => `${arCount(n, ["طلب محجوز واحد", "طلبان محجوزان", "طلبات محجوزة", "طلبًا محجوزًا"])}${n === 1 ? "" : n === 2 ? "، أولهما" : "، أولها"} الساعة ${at}${value ? `، بقيمة ${value}` : ""}`,
  ending: (names) => `آخر يوم لـ${names.map((name) => `«${name}»`).join(" و")}`,
  soldOut: "نفد يومين متتاليين",
  offers: "العروض والهدايا", how: "طريقة الطلب", gifts: "هدايا", off: (value) => `خصم ${value}`,
  used: (n, value) => `${arCount(n, ["مرة واحدة", "مرتان", "مرات", "مرة"])}${value ? `، خصم ${value}` : ""}`, meals: "عروض الوجبات، ومبلغ بيعها", mealsSold: (n) => `بيع ${arCount(n, ["وجبة واحدة", "وجبتين", "وجبات", "وجبة"])}`,
  mostBy: (name, n, all) => `${name}، ${n} من ${all}`,
  usual: (seconds) => `ترد عادةً خلال ${seconds < 60 ? "أقل من دقيقة" : minutes(Math.round(seconds / 60))}.`,
  tabs: "المواضيع", sales: "المبيعات", lost: "ضائعة", late: "متأخرة", hours: "الزحام",
  noItems: "أصناف هذا اليوم لم تُحفظ.",
  best: "الأكثر بيعًا", unsold: (names, more) => `لم يُبَع: ${names}${more ? ` و${more} أخرى` : ""}`,
  pressDay: "اضغط على يوم لفتحه", pressBar: "اضغط على يوم لترى مبلغه",
  noneLost: "لم يضِع أي طلب.", noneLate: (n) => `لم ينتظر أي طلب أكثر من ${minutes(n)}.`,
  cancelled: "ملغاة", waiting: "بلا رد",
  lostAnswer: (n, value) => stop(`${arCount(n, ["ضاع طلب واحد", "ضاع طلبان", "طلبات ضاعت", "طلبًا ضاعت"])}${value ? `، بقيمة ${value}` : ""}.`),
  lateAnswer: (n, late) => `${arCount(n, ["طلب واحد انتظر", "طلبان انتظرا", "طلبات انتظرت", "طلبًا انتظرت"])} الرد أكثر من ${minutes(late)}.`,
  longest: "أطول انتظار", wait: (seconds) => `${minutesOf(seconds)} د`,
  table: (name) => `طاولة ${name}`, delivery: "توصيل", pickup: "استلام",
  notTimed: "أوقات هذه الطلبات لم تُحفظ.",
  quiet: (list, more) => `بلا طلبات ${list}${more ? " وغيرها" : ""}`, stretch: (from, to) => `من ${from} إلى ${to}`,
  noQuiet: "وصلت طلبات في كل ساعة",
  atHour: (at, n) => `الساعة ${at}: ${orders(n)}`, lateThen: (n) => `${n} متأخرة`, lostThen: (n) => `${n} ضائعة`,
  keyOrders: "طلبات مؤكدة", keyLate: "متأخرة", keyLost: "ضائعة", keyQuiet: "بلا طلبات", drawing: "طلبات كل ساعة",
  todo: "ماذا تفعل", todoFirst: "ابدأ بهذا",
  span: { once: "من آخر 45 يومًا", stopped: "من آخر 45 يومًا", falling: "من آخر 8 أسابيع", quiet: "من آخر 4 أسابيع", busy: "من آخر 4 أسابيع", other: "من آخر 30 يومًا" },
  loading: "جارٍ تحميل التقرير", failed: "تعذّر تحميل التقرير.", failedHelp: "المشكلة من عندنا. حاول مرة أخرى بعد دقيقة.", retry: "أعد المحاولة",
  offline: "لا يوجد إنترنت.", offlineHelp: "تأكد من الواي فاي أو بيانات الهاتف، ثم أعد المحاولة.",
  expired: "ظل هذا التقرير مفتوحًا مدة طويلة.", expiredHelp: "افتح التقرير مرة أخرى من تيليجرام.",
  denied: "لا يمكنك رؤية هذا التقرير بعد.", deniedHelp: "اربط حساب تيليجرام هذا من تطبيق NexTap، أو اطلب من صاحب المكان السماح لك برؤية المبيعات.", openApp: "افتح NexTap",
  closed: "هذه الصفحة لا تستقبل طلبات.", closedHelp: "لذلك لا يوجد لها تقرير مبيعات.",
  busy: "فتحت التقرير مرات كثيرة.", busyHelp: "حاول مرة أخرى بعد دقيقة.",
  outside: "افتح هذه الصفحة من البوت في تيليجرام.", outsideHelp: "تقريرك يظهر هناك فقط.",
};
export const reportCopy: Record<Locale, ReportCopy> = { en, ar };

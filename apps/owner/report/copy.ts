// Owns the report page's own words in English and formal Arabic, and how it writes numbers, hours and days: always 1 2 3, in
// Arabic too. Every sentence says which days it is about, so it stays true for today so far, a day, 7 days and 30. Words it
// shares with Sales come from ../order-history/sales-copy.ts; the suggestions' words are ideas-copy.ts, and those of Customers customers-copy.ts.
import { hourName } from "@/apps/shared/clock";
import { arCount, enCount as counted } from "@/apps/shared/plural";
import { addDays, weekdayOf } from "../order-history/sales";
import { amounts, dayNames, longDate, type Locale } from "../order-history/sales-copy";
import { money } from "../order-history/sales-money";
import type { Span } from "./numbers";

/** Arabic digits and their separators as 1,234.5. */
export const digits = (text: string) => text.replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x660)).replaceAll("٬", ",").replaceAll("٫", ".");
export const cash = (minor: number, currency: string, locale: Locale) => digits(money(minor, currency, locale));
/** Nothing for no money, so a sentence can leave it out. */
export const sums = (value: Record<string, number>, currency: string, locale: Locale) =>
  Object.values(value).some((minor) => minor > 0) ? digits(amounts(value, currency, locale)) : "";
/** Keeps an amount and its currency on one line, in words that were not written here. */
export const glued = (text: string) => digits(text).replace(/(\d) (?=\u200f?ج\.)/g, "$1\u00a0").replace(/\b([A-Z]{3}) (?=\d)/g, "$1\u00a0");
// Arabic money ends with its own full stop ("ج.م."), so a sentence that ends in money takes no second one.
export const stop = (sentence: string) => sentence.replace(/(\.\u200f?)\.$/, "$1");

export const date = (day: string, locale: Locale) => digits(longDate(day, locale));
/** "Friday 13 November". */
export const dayTitle = (day: string, locale: Locale) => `${dayNames[locale].long[weekdayOf(day)]} ${date(day, locale)}`;
/** Under the café's name: "Yesterday, Fri 13 Nov". */
export function dayLine(day: string, today: string, locale: Locale): string {
  const near = day === today ? (locale === "ar" ? "اليوم، " : "Today, ") : day === addDays(today, -1) ? (locale === "ar" ? "أمس، " : "Yesterday, ") : "";
  return near + (locale === "ar" ? dayTitle(day, locale) : `${dayNames.en.button[weekdayOf(day)]} ${shortDate(day, "en")}`);
}
/** "13 Nov", and the whole month in Arabic. */
export const shortDate = (day: string, locale: Locale) => locale === "ar" ? date(day, locale) : new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }).format(Date.parse(`${day}T00:00:00Z`));

const arPart = (hour: number) => hour < 4 ? "ليلًا" : hour < 12 ? "صباحًا" : hour < 15 ? "ظهرًا" : "مساءً";
const twelve = (hour: number) => hour % 12 || 12;
/** "9 PM", "9 مساءً". */
export const hourWords = (hour: number, locale: Locale) => locale === "ar" ? `${twelve(hour)}\u00a0${arPart(hour)}` : hourName(hour, locale).replace(" ", "\u00a0");
/** "9:12 PM", "9:12 مساءً". */
export const timeWords = (hour: number, minute: number, locale: Locale) => `${twelve(hour)}:${String(minute).padStart(2, "0")}\u00a0${locale === "ar" ? arPart(hour) : hour < 12 ? "AM" : "PM"}`;
/** "from 8 to 10 PM", "from 11 AM to 1 PM". */
export function between(from: number, to: number, locale: Locale): string {
  const end = hourWords(to, locale), start = hourWords(from, locale), same = start.split("\u00a0")[1] === end.split("\u00a0")[1] && twelve(from) % 12 < twelve(to) % 12;
  return locale === "ar" ? `من ${same ? twelve(from) : start} إلى ${end}` : `from ${same ? twelve(from) : start} to ${end}`;
}
/** Under a drawing, where there is no room: "9 م", "12 ظ". */
export const hourMark = (hour: number, locale: Locale) => locale === "ar" && hour === 12 ? "12 ظ" : hourName(hour, locale);

// a number never ends a line before what it counts
const enCount = (...words: Parameters<typeof counted>) => counted(...words).replace(" ", "\u00a0");
const minutesOf = (seconds: number) => Math.max(1, Math.floor(seconds / 60));
type Near = { all: boolean; at: string };

/** The days at the end of a sentence; a whole day needs no words, as the page is about it. */
const enIn: Record<Span, string> = { today: " so far today", yesterday: "", day: "", "7": " in the last 7\u00a0days", "30": " in the last 30\u00a0days" };
const en = {
  title: "Report", oneDay: "One day", last: { "7": "Last 7 days", "30": "Last 30 days" }, which: "Which days", before: "The day before", after: "The day after", toToday: (from: string) => `${from} to today`,
  tooOld: "That day is too old to show here. This is yesterday.",
  other: "العربية", otherName: "اعرض الصفحة بالعربية",
  places: "Parts of the report", summary: "Summary", sales: "Sales", lost: "Lost", late: "Late", hours: "Busy",
  orders: (n: number) => enCount(n, "order"), none: "None",
  salesOf: (span: Span, day: string) => ({ today: "Today’s sales so far", yesterday: "Yesterday’s sales", day: `${day}’s sales`, "7": "Sales of the last 7 days", "30": "Sales of the last 30 days" })[span],
  ordersOf: (span: Span, day: string) => ({ today: "Today’s orders so far", yesterday: "Yesterday’s orders", day: `${day}’s orders`, "7": "Orders of the last 7 days", "30": "Orders of the last 30 days" })[span],
  noPrices: (range: boolean) => `The prices of ${range ? "these days" : "this day"} were not saved, so the money is not here.`,
  than: { day: (day: number) => `the ${dayNames.en.long[day]} before`, "7": "the 7 days before", "30": "the 30 days before" },
  change: (up: boolean, value: string, than: string, soFar: boolean) => `${value} ${up ? "more" : "less"} than ${than}${soFar ? ", at this hour" : ""}`,
  same: (than: string) => `About the same as ${than}`,
  bestIs: (name: string) => `Best seller: ${name}`,
  lostRow: "Lost orders", lateRow: "Late replies", busyRow: "Busiest hour", unknown: "Not known",
  worthWhen: (n: number, worth: string, near: Near | null) => {
    const when = near ? `${n === 1 ? "" : near.all ? "all " : "most "}${near.at}` : "", text = [worth ? `worth ${worth}` : "", when].filter(Boolean).join(", ");
    return text.charAt(0).toUpperCase() + text.slice(1);
  },
  at: (hour: string) => `at ${hour}`,
  waited: (n: number, minutes: number) => `${n === 1 ? "A customer" : "Customers"} waited more than ${enCount(minutes, "minute")}`,
  noOrders: (when: string) => `No orders ${when}`, longestQuiet: (when: string) => `Longest time without orders: ${when}`, everyHour: "An order came in every hour",
  today: "Today", tomorrow: "Tomorrow",
  booked: (n: number, at: string) => n === 1 ? `1 order booked, at ${at}` : `${n} orders booked, the first at ${at}`,
  ending: (name: string, today: boolean) => `${name} ends ${today ? "today" : "tomorrow"}`,
  pending: (n: number, value: string) => `${enCount(n, "order is", "orders are")} waiting for an answer now${value ? `, worth ${value}` : ""}.`, pendingSee: "See today’s orders",
  salesAnswer: (n: number, best: string, span: Span) => `You sold ${enCount(n, "order")}${enIn[span]}.${best ? ` ${best} sold most.` : ""}`, noSales: (span: Span) => `No order was confirmed${enIn[span]}.`,
  moneyDays: (n: number, unit: string) => `Sales of the last ${n} days${unit}`, unit: (currency: string) => `, in ${currency}`,
  dayMoney: (day: string, value: string) => `${day}: ${value}`,
  best: "Best sellers", number: "Sold", money: "Money", noItems: (range: boolean) => `The items of ${range ? "these days" : "this day"} were not saved.`,
  attention: "Needs your attention", notSold: { today: "No sales so far today", yesterday: "No sales yesterday", day: "No sales this day", "7": "No sales in 7 days", "30": "No sales in 30 days" } as Record<Span, string>,
  moreUnsold: (n: number) => `And ${enCount(n, "more item")} with no sales`, soldOut: (today: boolean): string => today ? "Sold out yesterday and today" : "Sold out two days in a row",
  how: "How people ordered", kinds: { dine_in: "At tables", delivery: "Delivery", pickup: "Pickup" },
  offers: "Offers and gifts", gifts: "Gifts", used: (n: number, value: string) => `${enCount(n, "time")}${value ? `, ${value} off` : ""}`, given: (n: number, value: string) => `${enCount(n, "time")}${value ? `, worth ${value}` : ""}`,
  meals: (n: number, value: string) => `${n} sold, ${value}`,
  lostAnswer: (n: number, value: string, span: Span) => `${enCount(n, "order was", "orders were")} lost${enIn[span]}${value ? `, worth ${value}` : ""}.`, noneLost: (span: Span) => `No order was lost${enIn[span]}.`,
  lostList: "The lost orders", lostNewest: "The newest lost orders", cancelled: "Cancelled", unanswered: "Nobody answered", more: (n: number) => `And ${enCount(n, "more order")}`,
  lateAnswer: (n: number, minutes: number, span: Span) => `${enCount(n, "order")} waited more than ${enCount(minutes, "minute")} for a reply${enIn[span]}.`,
  noneLate: (minutes: number, span: Span) => `No order waited more than ${enCount(minutes, "minute")} for a reply${enIn[span]}.`,
  notTimed: "The times of these orders were not saved.", usual: (seconds: number) => `You usually answered in ${seconds < 60 ? "under 1 minute" : enCount(Math.round(seconds / 60), "minute")}.`,
  longest: "Longest waits", wait: (seconds: number) => `${minutesOf(seconds)}\u00a0min`, table: (name: string) => `Table ${name}`, delivery: "Delivery", pickup: "Pickup",
  busyAnswer: (at: string, quiet: readonly string[], more: boolean, every: boolean, span: Span) =>
    `Busiest at ${at}${enIn[span]}.${quiet.length ? ` No orders ${quiet.join(" or ")}${more ? ", and at other times" : ""}.` : every ? " Orders came in every hour." : ""}`,
  perHour: "Orders each hour.", red: { lost: "Red: lost orders.", late: "Red: orders answered late." }, black: "Black: the busiest hour.", noneThen: "No orders", noneShort: "None",
  atHour: (at: string, n: number) => `${at}: ${enCount(n, "order")}`, lateThen: (n: number) => `${n} late`, lostThen: (n: number) => `${n} lost`, drawing: "Orders of each hour",
  topHours: "Busiest hours",
  empty: { range: "No orders came in these days.", today: "No orders yet today.", closed: "You were closed on this day.", none: "No orders came on this day." },
  closedDay: "Your opening hours say closed, and no order came.", openDay: (hours: number) => `You were open ${enCount(hours, "hour")}. Check that your page takes orders.`,
  newCafe: "No orders yet.", newCafeHelp: "Your report fills up by itself. You will see here:",
  newCafeRows: [["With your first order", "The money of the day, and what sold most"], ["The same day", "Orders you lost, and orders that waited too long"], ["After a week", "Better or worse than the week before"], ["After a few weeks", "What to do to sell more"]],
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
const orders = (n: number) => arCount(n, ["طلب واحد", "طلبان", "طلبات", "طلبًا"]).replace(" ", "\u00a0");
const minutes = (n: number) => arCount(n, ["دقيقة واحدة", "دقيقتين", "دقائق", "دقيقة"]).replace(" ", "\u00a0");
const times = (n: number) => arCount(n, ["مرة واحدة", "مرتان", "مرات", "مرة"]);
/** "its worth", for one, two or more orders. */
const worthOf = (n: number, value: string) => value ? `${n === 1 ? "قيمته" : n === 2 ? "قيمتهما" : "قيمتها"} ${value}` : "";
const comma = (value: string) => value ? `، ${value}` : "";
const arIn: Record<Span, string> = { today: " حتى الآن", yesterday: "", day: "", "7": " في آخر 7\u00a0أيام", "30": " في آخر 30\u00a0يومًا" };
const ar: ReportCopy = {
  title: "التقرير", oneDay: "يوم واحد", last: { "7": "آخر 7 أيام", "30": "آخر 30 يومًا" }, which: "الأيام", before: "اليوم السابق", after: "اليوم التالي", toToday: (from) => `من ${from} حتى اليوم`,
  tooOld: "ذلك اليوم قديم ولا يمكن عرضه هنا. هذا تقرير أمس.",
  other: "English", otherName: "Show this page in English",
  places: "أقسام التقرير", summary: "الملخص", sales: "المبيعات", lost: "الضائعة", late: "المتأخرة", hours: "الزحام",
  orders, none: "لا يوجد",
  salesOf: (span, day) => ({ today: "مبيعات اليوم حتى الآن", yesterday: "مبيعات أمس", day: `مبيعات يوم ${day}`, "7": "مبيعات آخر 7 أيام", "30": "مبيعات آخر 30 يومًا" })[span],
  ordersOf: (span, day) => ({ today: "طلبات اليوم حتى الآن", yesterday: "طلبات أمس", day: `طلبات يوم ${day}`, "7": "طلبات آخر 7 أيام", "30": "طلبات آخر 30 يومًا" })[span],
  noPrices: (range) => range ? "أسعار هذه الأيام لم تُحفظ، لذلك لا يظهر المبلغ." : "أسعار هذا اليوم لم تُحفظ، لذلك لا يظهر المبلغ.",
  than: { day: (day) => PREVIOUS[day]!, "7": "الأيام السبعة السابقة", "30": "الثلاثين يومًا السابقة" },
  change: (up, value, than, soFar) => `${up ? "أكثر" : "أقل"} من ${than}${soFar ? " حتى هذه الساعة" : ""} بـ ${value}`,
  same: (than) => `تقريبًا مثل ${than}`,
  bestIs: (name) => `الأكثر بيعًا: ${name}`,
  lostRow: "طلبات ضاعت", lateRow: "ردود متأخرة", busyRow: "أكثر ساعة زحامًا", unknown: "غير معروف",
  worthWhen: (n, worth, near) => [worthOf(n, worth), near ? `${n < 3 ? "" : near.all ? "كلها " : "معظمها "}${near.at}` : ""].filter(Boolean).join("، "),
  at: (hour) => `الساعة ${hour}`,
  waited: (n, late) => `${n === 1 ? "انتظر عميل واحد" : n === 2 ? "انتظر عميلان" : "انتظر العملاء"} أكثر من ${minutes(late)}`,
  noOrders: (when) => `لم يصل أي طلب ${when}`, longestQuiet: (when) => `أطول وقت بلا طلبات: ${when}`, everyHour: "وصلت طلبات في كل ساعة",
  today: "اليوم", tomorrow: "غدًا",
  booked: (n, at) => `${arCount(n, ["طلب محجوز واحد", "طلبان محجوزان", "طلبات محجوزة", "طلبًا محجوزًا"])}${n === 1 ? " الساعة" : n === 2 ? "، أولهما" : "، أولها"} ${at}`,
  // the name can be masculine or feminine, so it comes after the verb
  ending: (name, today) => `ينتهي ${today ? "اليوم" : "غدًا"}: ${name}`,
  pending: (n, value) => stop(`${arCount(n, ["طلب واحد ينتظر", "طلبان ينتظران", "طلبات تنتظر", "طلبًا تنتظر"])} الرد الآن${comma(worthOf(n, value))}.`), pendingSee: "شاهد طلبات اليوم",
  salesAnswer: (n, best, span) => `بعت ${arCount(n, ["طلبًا واحدًا", "طلبين", "طلبات", "طلبًا"]).replace(" ", "\u00a0")}${arIn[span]}${best ? `، والأكثر بيعًا ${best}` : ""}.`, noSales: (span) => `لم يُؤكد أي طلب${arIn[span]}.`,
  moneyDays: (n, unit) => `مبيعات آخر ${arCount(n, ["يوم", "يومين", "أيام", "يومًا"])}${unit}`, unit: (currency) => currency === "EGP" ? "، بالجنيه" : `، ${currency}`,
  dayMoney: (day, value) => `${day}: ${value}`,
  best: "الأكثر بيعًا", number: "العدد", money: "المبلغ", noItems: (range) => range ? "أصناف هذه الأيام لم تُحفظ." : "أصناف هذا اليوم لم تُحفظ.",
  attention: "يحتاج انتباهك", notSold: { today: "لا مبيعات اليوم حتى الآن", yesterday: "لا مبيعات أمس", day: "لا مبيعات في هذا اليوم", "7": "لا مبيعات في 7 أيام", "30": "لا مبيعات في 30 يومًا" },
  moreUnsold: (n) => `و${arCount(n, ["صنف واحد آخر", "صنفان آخران", "أصناف أخرى", "صنفًا آخر"])} بلا مبيعات`, soldOut: (today) => today ? "نفدت الكمية أمس واليوم" : "نفدت الكمية أمس وأول أمس",
  how: "كيف طلب العملاء", kinds: { dine_in: "على الطاولات", delivery: "توصيل", pickup: "استلام" },
  offers: "العروض والهدايا", gifts: "الهدايا", used: (n, value) => `${times(n)}${value ? `، خصم ${value}` : ""}`, given: (n, value) => `${times(n)}${value ? `، قيمتها ${value}` : ""}`,
  meals: (n, value) => `${arCount(n, ["وجبة واحدة", "وجبتان", "وجبات", "وجبة"])}، ${value}`,
  lostAnswer: (n, value, span) => stop(`${n === 1 || n === 2 || n > 10 ? "ضاع" : "ضاعت"} ${orders(n)}${arIn[span]}${comma(worthOf(n, value))}.`), noneLost: (span) => `لم يضِع أي طلب${arIn[span]}.`,
  lostList: "الطلبات التي ضاعت", lostNewest: "أحدث الطلبات التي ضاعت", cancelled: "أُلغي", unanswered: "لم يرد عليه أحد", more: (n) => `و${arCount(n, ["طلب واحد آخر", "طلبان آخران", "طلبات أخرى", "طلبًا آخر"])}`,
  lateAnswer: (n, late, span) => `${arCount(n, ["طلب واحد انتظر", "طلبان انتظرا", "طلبات انتظرت", "طلبًا انتظرت"]).replace(" ", "\u00a0")} الرد أكثر من ${minutes(late)}${arIn[span]}.`,
  noneLate: (late, span) => `لم ينتظر أي طلب الرد أكثر من ${minutes(late)}${arIn[span]}.`,
  notTimed: "أوقات هذه الطلبات لم تُحفظ.", usual: (seconds) => `ترد عادةً خلال ${seconds < 60 ? "أقل من دقيقة" : minutes(Math.round(seconds / 60))}.`,
  longest: "أطول انتظار للرد", wait: (seconds) => arCount(minutesOf(seconds), ["دقيقة واحدة", "دقيقتان", "دقائق", "دقيقة"]), table: (name) => `طاولة ${name}`, delivery: "توصيل", pickup: "استلام",
  busyAnswer: (at, quiet, more, every, span) => `أكثر ساعة زحامًا${arIn[span]}${arIn[span] ? ":" : ""} ${at}${quiet.length ? `، ولا طلبات ${quiet.join(" ولا ")}${more ? "، وفي أوقات أخرى" : ""}` : every ? "، ووصلت طلبات في كل ساعة" : ""}.`,
  perHour: "عدد الطلبات كل ساعة.", red: { lost: "الأحمر: طلبات ضاعت.", late: "الأحمر: طلبات تأخر الرد عليها." }, black: "الأسود: أكثر ساعة زحامًا.", noneThen: "لا طلبات", noneShort: "لا طلبات",
  atHour: (at, n) => `الساعة ${at}: ${orders(n)}`, lateThen: (n) => `المتأخر منها ${n}`, lostThen: (n) => `الضائع منها ${n}`, drawing: "طلبات كل ساعة",
  topHours: "أكثر الساعات",
  empty: { range: "لم تصل طلبات في هذه الأيام.", today: "لم تصل طلبات اليوم حتى الآن.", closed: "كان المكان مغلقًا في هذا اليوم.", none: "لم تصل طلبات في هذا اليوم." },
  closedDay: "هكذا تقول مواعيد العمل، ولم يصل أي طلب.", openDay: (hours) => `كان المكان مفتوحًا ${arCount(hours, ["ساعة واحدة", "ساعتين", "ساعات", "ساعة"])}. تأكد أن صفحتك تستقبل الطلبات.`,
  newCafe: "لا توجد طلبات بعد.", newCafeHelp: "يمتلئ تقريرك وحده، وسترى هنا:",
  newCafeRows: [["مع أول طلب", "مبلغ اليوم، والأكثر بيعًا"], ["في اليوم نفسه", "الطلبات الضائعة، والطلبات التي انتظرت كثيرًا"], ["بعد أسبوع", "هل كان اليوم أفضل من الأسبوع السابق"], ["بعد عدة أسابيع", "ماذا تفعل لتبيع أكثر"]],
  loading: "جارٍ تحميل التقرير", failed: "تعذّر تحميل التقرير.", failedHelp: "المشكلة من عندنا. حاول مرة أخرى بعد دقيقة.", retry: "أعد المحاولة",
  offline: "لا يوجد إنترنت.", offlineHelp: "تأكد من الواي فاي أو بيانات الهاتف، ثم أعد المحاولة.",
  expired: "ظل هذا التقرير مفتوحًا مدة طويلة.", expiredHelp: "افتح التقرير مرة أخرى من تيليجرام.",
  denied: "لا يمكنك رؤية هذا التقرير بعد.", deniedHelp: "اربط حساب تيليجرام هذا من تطبيق NexTap، أو اطلب من صاحب المكان السماح لك برؤية المبيعات.", openApp: "افتح NexTap",
  closed: "هذه الصفحة لا تستقبل طلبات.", closedHelp: "لذلك لا يوجد لها تقرير مبيعات.",
  busy: "فتحت التقرير مرات كثيرة.", busyHelp: "حاول مرة أخرى بعد دقيقة.",
  outside: "افتح هذه الصفحة من البوت في تيليجرام.", outsideHelp: "تقريرك يظهر هناك فقط.",
};
export const spanWords: Record<Locale, Record<Span, string>> = { en: enIn, ar: arIn };
export const reportCopy: Record<Locale, ReportCopy> = { en, ar };

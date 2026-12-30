// Owns the Sales page's words in English and formal Arabic, and how it writes money, counts, dates and week days.
// Excludes the numbers themselves (sales.ts).
import { hourName } from "@/apps/shared/clock";
import { arCount, enCount } from "@/apps/shared/plural";
import { money, moneySumParts } from "./sales-money";
import type { Money, SalesRange } from "./sales";

export type Locale = "en" | "ar";

const DAYS = {
  en: { long: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"], button: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"], head: ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"] },
  ar: { long: ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"], button: ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"], head: ["أحد", "اثنين", "ثلاثاء", "أربعاء", "خميس", "جمعة", "سبت"] },
};
/** The week day without "ال", for "4 أيام ثلاثاء". */
const bare = (day: number) => DAYS.ar.long[day]!.replace(/^ال/, "");

const en = {
  orders: "Orders", sales: "Sales", view: "Orders or sales", rangeLabel: "Days", weekLabel: "Week day", all: "All",
  ranges: { today: "Today", "7": "7 days", "30": "30 days", all: "All" },
  count: (n: number) => enCount(n, "order"),
  average: (value: string, some = false) => some ? `about ${value} per priced order` : `about ${value} each`,
  unpriced: (n: number) => `${enCount(n, "order")} without a price, not in the money`,
  than: (range: "7" | "30", up: boolean) => `${up ? "more" : "less"} than the ${range} days before`,
  sameMoney: (range: "7" | "30") => `About the same money as the ${range} days before`,
  // why the money moved: how many orders, and what each one paid; `n` and `each` are 0 or empty when about the same
  why: (n: number, up: boolean, each: string, eachUp: boolean) => {
    const orders = n ? `${enCount(n, up ? "more order" : "fewer order", up ? "more orders" : "fewer orders")}` : "About the same number of orders";
    const paid = each ? `each paid ${each} ${eachUp ? "more" : "less"}` : "each paid about the same";
    return `${orders}, ${n && each && up !== eachUp ? "but" : "and"} ${paid}.`;
  },
  arrows: (range: "7" | "30") => `▲ ▼ compare with the ${range} days before.`,
  lostChange: (n: number, up: boolean) => n ? `${n} ${up ? "more" : "fewer"}` : "No change",
  lostCounts: (now: number, before: number, days: number) => days === 7 ? `${now} in the last 7 full days, ${before} in the 7 before.` : `${now} in the last 4 weeks up to yesterday, ${before} in the 4 before.`,
  itemChange: (percent: number) => percent === 0 ? "the same as before" : `${Math.abs(percent)}% ${percent > 0 ? "more" : "less"} than before`,
  confirmed: (n: number) => enCount(n, "confirmed order"),
  weekdays: (day: number, n: number) => enCount(n, DAYS.en.long[day]!),
  usual: (value: string, day: number) => `A usual ${DAYS.en.long[day]} brings ${value}.`,
  bestDay: (day: number) => `${DAYS.en.long[day]} is your best day.`,
  busiestSquare: (day: number, from: string, to: string) => `You are busiest on ${DAYS.en.long[day]}s, ${from} to ${to}.`,
  busiestHour: (at: string) => `Busiest around ${at}.`,
  sells: (name: string) => `${name} sells most.`,
  offerMost: (name: string) => `${name} is your most used offer.`,
  mealMost: (name: string) => `${name} is your best meal offer.`,
  lostLine: (n: number) => `${enCount(n, "order")} did not go through.`,
  lostWorth: (n: number, value: string) => `${enCount(n, "order")} did not go through, worth ${value}.`,
  mostKind: { dine_in: "Most orders are at tables.", delivery: "Most orders are for delivery.", pickup: "Most orders are for pickup." },
  comeBack: (n: number) => n === 1 ? "1 customer keeps coming back." : `${n} customers keep coming back.`,
  moneyBy: { day: "Money by day", week: "Money by week", month: "Money by month" },
  weekOf: (date: string) => `Week of ${date}`,
  busy: "Busy times", busyHint: "Darker means more orders. Press a square.",
  square: (day: number, from: string, to: string) => `${DAYS.en.long[day]}, ${from} to ${to}`,
  soldThen: "Sold then", nothingSold: "Nothing sold then.",
  each: (day: number) => `Each ${DAYS.en.long[day]}`,
  hoursOn: (day: number) => `Hours on ${DAYS.en.long[day]}s`, hoursToday: "Hours today",
  topOn: (day: number) => `Top on ${DAYS.en.long[day]}s`, topToday: "Top today",
  items: "Items", offers: "Offers", lost: "Lost orders", how: "How people order", regulars: "Regular customers",
  noItems: "Nothing sold", noOffers: "None used",
  none: "None",
  share: (tables: number, delivery: number, pickup: number) => `Tables ${tables}% · Delivery ${delivery}% · Pickup ${pickup}%`,
  regularsLine: "See who keeps coming back.",
  byNumber: "By number", byMoney: "By money", order: "Order by",
  most: "Sells most", least: "Sells least", never: "Not sold in these days", more: (n: number) => `and ${n} more`, showAll: "Show all",
  together: "Often bought together", inOrders: (n: number) => enCount(n, "order"), bought: "Bought with it",
  sold: (n: number) => `${n} sold`, whenItSells: "When it sells", mostOn: (day: number, from: string, to: string) => `Sells most on ${DAYS.en.long[day]}s, ${from} to ${to}.`,
  choices: "Choices people pick", noSales: "Not sold in these days.",
  itemMoney: "Item money is before offers, tax and service.",
  orderOffers: "Order offers", mealOffers: "Meal offers", used: (n: number) => `Used ${enCount(n, "time")}`, off: (value: string) => `${value} off`,
  offerNote: "The money beside an order offer is what those orders paid.", noOfferUse: "No offer was used in these days.",
  cancelled: "Cancelled", waiting: "Not answered", fake: (n: number) => `Fake orders your staff ignored: ${n}. Not counted here.`,
  tables: "Tables", delivery: "Delivery", pickup: "Pickup", busiest: (list: string) => `Busiest: ${list}`, table: (t: string) => `table ${t}`,
  confirmTime: "Time to confirm", usually: "Usually", minutes: (seconds: number) => seconds < 60 ? "under 1 min" : `${Math.round(seconds / 60)} min`,
  daysMissing: (days: string) => `Couldn't load the orders of ${days}. This list may be missing some.`,
  noRegulars: "No one has ordered 3 times in these days.", noName: "No name", chat: "Chat", call: "Call",
  empty: "No sales yet", emptyBody: "Sales appear here after your first order.", emptyRange: "No orders in these days.",
  emptyWeekday: (day: number) => `No ${DAYS.en.long[day]} orders in these days.`,
  failed: "Couldn't load your sales.", retry: "Try again",
  // what the plan does not have
  lastDays: "Last 7 days, today included", noneConfirmed: "No confirmed orders in the last 7 days.",
  withPro: "More with Pro", olderDays: "30 days, all time and each week day", compare: "Compared with the days before",
  tier: (n: number) => `Tier ${n}`, ask: "Ask NexTap to change your plan.",
  regularsNote: (n: number, range: SalesRange, weekday: number | null) => `${n} or more orders with the same phone number ${range === "today" ? "today" : `in the last ${range === "all" ? 45 : range} days`}${weekday === null ? "" : `, ${DAYS.en.long[weekday]}s only`}. An order with no number is not counted.`,
};

export type SalesCopy = typeof en;

// Arabic money ends with its own full stop ("ج.م."), so a sentence that ends in money takes no second one.
const stop = (sentence: string) => sentence.replace(/(\.\u200f?)\.$/, "$1");
const earlierDays = (range: "7" | "30") => range === "7" ? "الأيام السبعة السابقة" : "الثلاثين يومًا السابقة";
const orders = (n: number) => arCount(n, ["طلب واحد", "طلبان", "طلبات", "طلبًا"]);
const times = (n: number) => arCount(n, ["مرة واحدة", "مرتين", "مرات", "مرة"]);
const lostArabic = (n: number) => n === 1 ? "طلب واحد لم يكتمل" : n === 2 ? "طلبان لم يكتملا" : `${n} ${n >= 11 ? "طلبًا" : "طلبات"} لم تكتمل`;
const ar: SalesCopy = {
  orders: "الطلبات", sales: "المبيعات", view: "الطلبات أو المبيعات", rangeLabel: "الأيام", weekLabel: "يوم الأسبوع", all: "كل الأيام",
  ranges: { today: "اليوم", "7": "7 أيام", "30": "30 يومًا", all: "كل المدة" },
  count: orders,
  confirmed: (n) => arCount(n, ["طلب مؤكد واحد", "طلبان مؤكدان", "طلبات مؤكدة", "طلبًا مؤكدًا"]),
  average: (value, some) => some ? `حوالي ${value} للطلب المسعّر` : `حوالي ${value} للطلب`,
  unpriced: (n) => `${orders(n)} بدون سعر، خارج المبلغ`,
  than: (range, up) => `${up ? "أكثر" : "أقل"} من ${earlierDays(range)}`,
  sameMoney: (range) => `المبلغ تقريبًا مثل ${earlierDays(range)}`,
  why: (n, up, each, eachUp) => {
    const count = n ? arCount(n, ["طلب واحد", "طلبان", "طلبات", "طلبًا"]) + (up ? " أكثر" : " أقل") : "عدد الطلبات لم يتغير تقريبًا";
    const paid = each ? `متوسط الطلب ${eachUp ? "أعلى" : "أقل"} بمبلغ ${each}` : "متوسط الطلب لم يتغير تقريبًا";
    return stop(`${count}، ${n && each && up !== eachUp ? "لكن " : "و"}${paid}.`);
  },
  arrows: (range) => `▲ ▼ مقارنة مع ${earlierDays(range)}.`,
  lostChange: (n, up) => n ? `${n} ${up ? "أكثر" : "أقل"}` : "لم يتغير",
  lostCounts: (now, before, days) => days === 7 ? `${now} في آخر 7 أيام كاملة، و${before} في السبعة التي قبلها.` : `${now} في آخر 4 أسابيع حتى أمس، و${before} في الأربعة التي قبلها.`,
  itemChange: (percent) => percent === 0 ? "مثل الفترة السابقة" : `${percent > 0 ? "أعلى" : "أقل"} بنسبة ${Math.abs(percent)}% من قبل`,
  weekdays: (day, n) => n === 1 ? `يوم ${bare(day)} واحد` : n === 2 ? `يوما ${bare(day)}` : `${n} ${n >= 11 ? "يوم" : "أيام"} ${bare(day)}`,
  usual: (value, day) => `في ${DAYS.ar.long[day]} المعتاد تبيع بمبلغ ${value}.`,
  bestDay: (day) => `${DAYS.ar.long[day]} هو أفضل أيامك.`,
  busiestSquare: (day, from, to) => `أكثر الزحام يوم ${DAYS.ar.long[day]}، من ${from} إلى ${to}.`,
  busiestHour: (at) => `أكثر الزحام حوالي ${at}.`,
  sells: (name) => `${name} هو الأكثر مبيعًا.`,
  offerMost: (name) => `${name} هو العرض الأكثر استخدامًا.`,
  mealMost: (name) => `${name} هو أفضل عروض الوجبات.`,
  lostLine: (n) => `${lostArabic(n)}.`,
  lostWorth: (n, value) => stop(`${lostArabic(n)}، بقيمة ${value}.`),
  mostKind: { dine_in: "أغلب الطلبات من الطاولات.", delivery: "أغلب الطلبات للتوصيل.", pickup: "أغلب الطلبات للاستلام." },
  comeBack: (n) => n === 1 ? "عميل واحد يعود إليك." : n === 2 ? "عميلان يعودان إليك." : `${n} ${n >= 11 ? "عميلًا يعودون" : "عملاء يعودون"} إليك.`,
  moneyBy: { day: "المبيعات كل يوم", week: "المبيعات كل أسبوع", month: "المبيعات كل شهر" },
  weekOf: (date) => `أسبوع ${date}`,
  busy: "أوقات الزحام", busyHint: "الأغمق يعني طلبات أكثر. اضغط على مربع.",
  square: (day, from, to) => `${DAYS.ar.long[day]}، من ${from} إلى ${to}`,
  soldThen: "ما بيع وقتها", nothingSold: "لم يُبَع شيء وقتها.",
  each: (day) => `كل ${bare(day)}`,
  hoursOn: (day) => `ساعات أيام ${DAYS.ar.long[day]}`, hoursToday: "ساعات اليوم",
  topOn: (day) => `الأكثر في أيام ${DAYS.ar.long[day]}`, topToday: "الأكثر اليوم",
  items: "الأصناف", offers: "العروض", lost: "الطلبات الضائعة", how: "طريقة الطلب", regulars: "العملاء الدائمون",
  noItems: "لم يُبَع شيء", noOffers: "لم يُستخدم أي عرض",
  none: "لا يوجد",
  share: (tables, delivery, pickup) => `الطاولات ${tables}% · التوصيل ${delivery}% · الاستلام ${pickup}%`,
  regularsLine: "اعرف من يعود إليك.",
  byNumber: "حسب العدد", byMoney: "حسب المبلغ", order: "الترتيب",
  most: "الأكثر بيعًا", least: "الأقل بيعًا", never: "لم تُبَع في هذه الأيام", more: (n) => `و${n} أخرى`, showAll: "عرض الكل",
  together: "تُشترى معًا كثيرًا", inOrders: orders, bought: "يُشترى معه",
  sold: (n) => `المباع: ${n}`, whenItSells: "متى يُباع", mostOn: (day, from, to) => `أكثر بيعه يوم ${DAYS.ar.long[day]}، من ${from} إلى ${to}.`,
  choices: "اختيارات العملاء", noSales: "لم يُبَع في هذه الأيام.",
  itemMoney: "مبالغ الأصناف قبل العروض والضريبة والخدمة.",
  orderOffers: "عروض الطلب", mealOffers: "عروض الوجبات", used: (n) => `استُخدم ${times(n)}`, off: (value) => `خصم ${value}`,
  offerNote: "المبلغ بجانب عرض الطلب هو ما دفعته تلك الطلبات.", noOfferUse: "لم يُستخدم أي عرض في هذه الأيام.",
  cancelled: "ملغاة", waiting: "بلا رد", fake: (n) => `طلبات وهمية تجاهلها الموظفون: ${n}. غير محسوبة هنا.`,
  tables: "الطاولات", delivery: "التوصيل", pickup: "الاستلام", busiest: (list) => `الأكثر طلبًا: ${list}`, table: (t) => `طاولة ${t}`,
  confirmTime: "وقت التأكيد", usually: "في المعتاد", minutes: (seconds) => seconds < 60 ? "أقل من دقيقة" : `${Math.round(seconds / 60)} د`,
  daysMissing: (days) => `تعذّر تحميل طلبات ${days}. قد ينقص هذه القائمة بعض العملاء.`,
  noRegulars: "لم يطلب أحد 3 مرات في هذه الأيام.", noName: "بدون اسم", chat: "محادثة", call: "اتصال",
  empty: "لا توجد مبيعات بعد", emptyBody: "تظهر المبيعات هنا بعد أول طلب.", emptyRange: "لا توجد طلبات في هذه الأيام.",
  emptyWeekday: (day) => `لا توجد طلبات يوم ${bare(day)} في هذه الأيام.`,
  failed: "تعذّر تحميل المبيعات.", retry: "أعد المحاولة",
  lastDays: "آخر 7 أيام، ومنها اليوم", noneConfirmed: "لا توجد طلبات مؤكدة في آخر 7 أيام.",
  withPro: "المزيد مع Pro", olderDays: "30 يومًا، وكل المدة، وكل يوم من الأسبوع", compare: "المقارنة مع الأيام السابقة",
  tier: (n) => `الباقة ${n}`, ask: "اطلب من NexTap تغيير باقتك.",
  regularsNote: (n, range, weekday) => `${n} طلبات أو أكثر بنفس رقم الهاتف ${range === "today" ? "اليوم" : `في آخر ${range === "7" ? "7 أيام" : `${range === "all" ? 45 : range} يومًا`}`}${weekday === null ? "" : `، أيام ${DAYS.ar.long[weekday]} فقط`}. الطلب بلا رقم لا يُحتسب.`,
};

export const salesCopy: Record<Locale, SalesCopy> = { en, ar };
export const dayNames = DAYS;

const dayDate = (day: string, locale: Locale, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", { ...options, timeZone: "UTC" }).format(Date.parse(`${day}T00:00:00Z`));
export const longDate = (day: string, locale: Locale) => dayDate(day, locale, { day: "numeric", month: "long" });
export const monthName = (month: string, locale: Locale) => dayDate(`${month}-01`, locale, { month: "long", year: "numeric" });
export const hour = hourName;

/** "EGP 915"; two currencies side by side; zero in the café's currency when there is none. */
export function amounts(value: Money, currency: string, locale: Locale): string {
  const parts = moneySumParts(value);
  return parts.length ? parts.map(([code, minor]) => money(minor, code, locale)).join(" · ") : money(0, currency, locale);
}

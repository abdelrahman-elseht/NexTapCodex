// The cashier orders page's words in English and formal Arabic, and how it says time and a masked number.
import { clockTime } from "@/apps/shared/clock";
import { arCount, enCount } from "@/apps/shared/plural";
import { shownZone } from "../../../order-history/safety";
import { orderHeading } from "../../order-lines";
import type { PagerOrder } from "../../pager-order";
import type { SendProblem } from "./held-answer";
import { RECEIVED_MS, type Tab } from "./tabs";

export type Locale = "en" | "ar";

const minutes = (n: number, ar: boolean) => ar ? arCount(n, ["دقيقة واحدة", "دقيقتان", "دقائق", "دقيقة"]) : `${n} min`;
/** After «منذ» and «متأخر» the dual takes its other form. */
const by = (n: number, ar: boolean) => ar ? arCount(n, ["دقيقة واحدة", "دقيقتين", "دقائق", "دقيقة"]) : `${n} min`;
const ago = (n: number, ar: boolean) => ar ? `منذ ${by(n, ar)}` : `${n} min ago`;
/** The heading of Ready's section for orders the customer says they have ("I got it"), and the mark on one of them. */
export const pickedUpHeading: Record<Locale, string> = { en: "Picked up by customer", ar: "استلمها العميل" };
export const pickedUpMark: Record<Locale, string> = { en: "Picked up by customer", ar: "استلمه العميل" };

/** Ready with the customer's page closed, above the button that sends them a WhatsApp. */
export const closedText: Record<Locale, string> = { en: "The customer's page is closed, so no alert reached them.", ar: "صفحة العميل مغلقة، فلم يصله تنبيه." };

/** Whole minutes until such an order leaves the list (tabs.ts RECEIVED_MS). */
export function leavesText(gotAt: number, now: number, ar: boolean): string {
  const left = gotAt + RECEIVED_MS - now;
  if (left <= 60_000) return ar ? "يختفي تلقائيًا بعد أقل من دقيقة" : "Leaves by itself in less than a minute";
  const n = Math.ceil(left / 60_000);
  return ar ? `يختفي تلقائيًا بعد ${by(n, ar)}` : `Leaves by itself in ${by(n, ar)}`;
}

/** On the café's clock, not the phone's. */
export const clock = (at: number, ar: boolean) => clockTime(at, ar ? "ar" : "en", shownZone());

/** "Just now", "6 min ago", or the time once it is over an hour old. */
export function sinceText(at: number, now: number, ar: boolean): string {
  const n = Math.floor((now - at) / 60_000);
  if (n < 1) return ar ? "الآن" : "Just now";
  return n < 60 ? ago(n, ar) : ar ? `الساعة ${clock(at, ar)}` : `At ${clock(at, ar)}`;
}

/** `past`: minutes past the customer's countdown (tabs.ts overdue). */
export function dueText(past: number, ar: boolean): string {
  if (past > 0) return ar ? `متأخر ${by(past, ar)}` : `Late by ${by(past, ar)}`;
  if (past === 0) return ar ? "حان الوقت" : "Due now";
  return ar ? `باقي ${minutes(-past, ar)}` : `${minutes(-past, ar)} left`;
}

export const readySince = (at: number, now: number, ar: boolean) => {
  const n = Math.floor((now - at) / 60_000);
  if (n < 1) return ar ? "جاهز الآن" : "Ready just now";
  return ar ? `جاهز ${ago(n, ar)}` : `Ready ${ago(n, ar)}`;
};

/** "Table 1", or "Pickup · Kira": which order a short line is about. */
export const placeName = (order: PagerOrder, locale: Locale) => orderHeading(order.mode ? order : { ...order, name: "" }, locale);

/** 010•••456 */
export const masked = (phone: string) => `${phone.slice(0, 3)}•••${phone.slice(-3)}`;

/** "2× Flat white, 1× Croissant" */
export const itemsLine = (order: PagerOrder, locale: Locale) => order.items.map((item) => `${item.q}× ${item.n}`).join(locale === "ar" ? "، " : ", ");

/** What a row says under its items when the notification could not carry them all. */
export const moreItems = (n: number, locale: Locale) => locale === "ar" ? `و${arCount(n, ["صنف آخر", "صنفان آخران", "أصناف أخرى", "صنفًا آخر"])}` : `+${enCount(n, "more item")}`;

export const tabName: Record<Tab, Record<Locale, string>> = {
  new: { en: "New", ar: "جديد" }, making: { en: "Making", ar: "قيد التحضير" }, ready: { en: "Ready", ar: "جاهز" }, later: { en: "Later", ar: "لاحقًا" },
};

export const emptyText: Record<Tab, Record<Locale, string>> = {
  new: { en: "New orders appear here.", ar: "تظهر الطلبات الجديدة هنا." },
  making: { en: "Orders you confirm appear here until they are ready.", ar: "تظهر هنا الطلبات التي تؤكدها حتى تجهز." },
  ready: { en: "Ready orders appear here until they are picked up.", ar: "تظهر هنا الطلبات الجاهزة حتى يتم استلامها." },
  later: { en: "Orders booked for a later time wait here. We remind you when to start.", ar: "تنتظر هنا الطلبات المحجوزة لوقت لاحق، ونذكّرك عندما يحين وقت تحضيرها." },
};

/** New when this phone has no alerts: an order another phone received never gets here, so nothing is promised. */
export const emptyNoAlerts: Record<Locale, string> = { en: "Turn on alerts so new orders show here.", ar: "شغّل التنبيهات لتظهر الطلبات الجديدة هنا." };

export const newCame = (n: number, ar: boolean) => !ar ? `${enCount(n, "new order")} came`
  : n === 1 ? "وصل طلب جديد" : n === 2 ? "وصل طلبان جديدان" : `${n <= 10 ? "وصلت" : "وصل"} ${arCount(n, ["طلب جديد", "طلبان جديدان", "طلبات جديدة", "طلبًا جديدًا"])}`;

/** On a cancelled order: who cancelled it. Only the customer's cancel is marked. */
export const cancelledText = (byGuest: true | boolean | undefined, ar: boolean): string => byGuest
  ? (ar ? "ألغى العميل هذا الطلب." : "The customer cancelled this order.") : (ar ? "ألغى الموظفون هذا الطلب." : "Staff cancelled this order.");

/** Why a held answer is not known to be taken; the order waits in New. */
export function problemText(problem: SendProblem, ar: boolean): string {
  const texts: Record<SendProblem, [string, string]> = {
    unsure: ["Connection lost. Checking this order.", "انقطع الاتصال. جارٍ التحقق من هذا الطلب."],
    lost: ["Connection lost. Press Try again.", "انقطع الاتصال. اضغط «حاول مرة أخرى»."],
    signed_out: ["Your sign-in ended, so the order is not answered yet.", "انتهى تسجيل دخولك، فلم يتم الرد على الطلب بعد."],
    gone: ["This order can no longer be answered.", "لم يعد من الممكن الرد على هذا الطلب."],
    failed: ["Not saved, so the order is not answered yet.", "لم يُحفظ، فلم يتم الرد على الطلب بعد."],
  };
  return texts[problem][ar ? 1 : 0];
}

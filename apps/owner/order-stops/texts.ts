// The pure part of "Stop orders" on the owner app's screens: which lines the card shows, when a stop has ended, the
// café's clock and every English and Arabic word. Excludes requests (sources.ts) and what is drawn (order-stops-card.tsx,
// stop-sheet.tsx). "Open" here only means not stopped, not that the café is open by its hours.
import { hourName, zoneWords } from "@/apps/shared/clock";
import { BEGUN_BEFORE_MS, type OrderStops, type OrderStopType, type StopDuration } from "@/workers/phase1-foundation/src/domain/order-stops";

export type Locale = "en" | "ar";
export type { OrderStopType, StopDuration };
export type StopType = OrderStopType | "all";
export type Stop = { from: number; until: number | null };
/** routes/owner-order-stops.ts, both the owner's and the cashier's. */
export type OrderStopsAnswer = { stops: OrderStops; timezone: string; pageFollowsTimes: boolean; orderTypes: OrderStopType[];
  booking: boolean; canStop: boolean };
export type StopChange = { action: "stop"; type: StopType; duration: StopDuration } | { action: "resume"; type: StopType };
/** Why a read or a change did not go through. `gone`: this screen may not use it, so the card is not shown. */
export type StopsProblem = "offline" | "conflict" | "refused" | "gone" | "failed";

/** The stop still running at `now`, or null: one whose time has passed is open again. */
export function runningStop(stops: OrderStops, type: OrderStopType, now: number): Stop | null {
  const stop = stops[type];
  return stop && (stop.until === null || stop.until > now) ? stop : null;
}

export type CardView = { kind: "hidden" } | { kind: "publish_first" }
  | { kind: "lines"; canStop: boolean; lines: Array<{ type: OrderStopType; stop: Stop | null }> };

/** What the card shows. Below the tier with live orders it stays away, except to turn on a type that is still stopped. A page
 *  that does not follow order times yet would take orders through a stop, so it gets no stop, only the way to publish. */
export function cardView(answer: OrderStopsAnswer, now: number): CardView {
  const lines = answer.orderTypes.map((type) => ({ type, stop: runningStop(answer.stops, type, now) }));
  if (!lines.length) return { kind: "hidden" };
  if (!answer.pageFollowsTimes) return answer.canStop ? { kind: "publish_first" } : { kind: "hidden" };
  if (!answer.canStop && !lines.some((line) => line.stop)) return { kind: "hidden" };
  return { kind: "lines", canStop: answer.canStop, lines };
}

/** The card in a few words, for its line in the order settings: a stopped type is named so it is seen without opening. */
export function shortState(view: Exclude<CardView, { kind: "hidden" }>, locale: Locale, booking: boolean): string {
  const en = locale === "en";
  if (view.kind === "publish_first") return en ? "Publish first" : "انشر الصفحة أولًا";
  const stopped = view.lines.filter((line) => line.stop);
  if (!stopped.length) return en ? "All open" : "الكل مفتوح";
  if (stopped.length === view.lines.length && stopped.length > 1) return en ? "All stopped" : "الكل متوقف";
  const names = stopped.map((line) => typeName(line.type, locale, booking)).join(en ? ", " : "، ");
  return en ? `${names} stopped` : `${names}: متوقف`;
}

/** A delivery or pickup stopped a moment ago: the server still takes one a customer was already sending, until `until`.
 *  Null once that time passed. Table orders stop at once. */
export function lateArrivals(stops: OrderStops, now: number): { types: OrderStopType[]; until: number } | null {
  const fresh = (["delivery", "pickup"] as const).flatMap((type) => {
    const stop = runningStop(stops, type, now);
    return stop && now - stop.from < BEGUN_BEFORE_MS ? [{ type, until: stop.from + BEGUN_BEFORE_MS }] : [];
  });
  return fresh.length ? { types: fresh.map((each) => each.type), until: Math.max(...fresh.map((each) => each.until)) } : null;
}

export function lateText(late: { types: OrderStopType[]; until: number }, locale: Locale, timezone: string, booking: boolean): string {
  const at = `${cafeClock(late.until, locale, timezone)} ${zoneWords(timezone, locale)}`;
  const delivery = late.types.includes("delivery"), pickup = late.types.includes("pickup");
  if (locale === "en") {
    const what = delivery && pickup ? (booking ? "delivery or booking" : "delivery or pickup") : delivery ? "delivery" : booking ? "booking" : "pickup";
    return `A ${what} a customer was already sending can still arrive until ${at}.`;
  }
  const what = delivery && pickup ? (booking ? "توصيل أو حجز" : "توصيل أو استلام") : delivery ? "توصيل" : booking ? "حجز" : "استلام";
  return `قد يصل طلب ${what} كان العميل قد بدأ إرساله، حتى الساعة ${at}.`;
}

/** The next time a running stop ends, so the screen can turn it to Open by the clock; null when none will. */
export function nextStopEnd(stops: OrderStops, now: number): number | null {
  const ends = Object.values(stops).map((stop) => stop.until).filter((until): until is number => until !== null && until > now);
  return ends.length ? Math.min(...ends) : null;
}

/** A time on the café's clock, whatever the phone's time zone is. */
export function cafeClock(at: number, locale: Locale, timezone: string): string {
  const format = (timeZone: string) => new Intl.DateTimeFormat(locale === "ar" ? "ar-EG-u-nu-latn" : "en-US", { timeZone, hour: "numeric", minute: "2-digit" }).format(at);
  try { return format(timezone); } catch { return format("Africa/Cairo"); }
}

export function statusText(stop: Stop | null, locale: Locale, timezone: string): string {
  const en = locale === "en";
  if (!stop) return en ? "Open" : "مفتوح";
  if (stop.until === null) return en ? "Stopped until you turn it on" : "متوقف حتى تشغّله";
  const at = `${cafeClock(stop.until, locale, timezone)} ${zoneWords(timezone, locale)}`;
  return en ? `Stopped until ${at}` : `متوقف حتى الساعة ${at}`;
}

type Names = { en: string; ar: string; stopEn: string; stopAr: string };
const types: Record<StopType, Names> = {
  all: { en: "All orders", ar: "كل الطلبات", stopEn: "Stop all orders", stopAr: "إيقاف كل الطلبات" },
  dine_in: { en: "On-site", ar: "الطلب داخل المكان", stopEn: "Stop on-site orders", stopAr: "إيقاف الطلب داخل المكان" },
  delivery: { en: "Delivery", ar: "التوصيل", stopEn: "Stop delivery", stopAr: "إيقاف التوصيل" },
  pickup: { en: "Pickup", ar: "الاستلام", stopEn: "Stop pickup", stopAr: "إيقاف الاستلام" },
};
// A salon's or clinic's page sends its booking request through pickup (domain/business-type-wording.ts).
const bookingNames: Names = { en: "Booking requests", ar: "الحجز", stopEn: "Stop booking requests", stopAr: "إيقاف الحجز" };
const namesOf = (type: StopType, booking: boolean) => booking && type === "pickup" ? bookingNames : types[type];

export const typeName = (type: StopType, locale: Locale, booking: boolean) => namesOf(type, booking)[locale];
/** Home's switch for one type: the on-site one is "Table" there. */
export const chipName = (type: StopType, locale: Locale, booking: boolean) =>
  type === "dine_in" ? (locale === "en" ? "Table" : "الطاولة") : typeName(type, locale, booking);

/** The sheet's button says what it will do; with nothing chosen it says to choose. */
export function stopButtonText(type: StopType | null, locale: Locale, booking: boolean): string {
  if (!type) return locale === "en" ? "Choose what to stop" : "اختر ما تريد إيقافه";
  const names = namesOf(type, booking);
  return locale === "en" ? names.stopEn : names.stopAr;
}

export const durations: ReadonlyArray<{ id: StopDuration; en: string; ar: string }> = [
  { id: "30_minutes", en: "30 minutes", ar: "30 دقيقة" },
  { id: "today", en: "Rest of today", ar: "بقية اليوم" },
  { id: "until_on", en: "Until I turn it on", ar: "حتى أشغّلها" },
];

/** A duration as the sheet offers it. "Rest of today" ends at 4 AM on the café's clock (domain/order-stops.ts), so it says so. */
export function durationText(duration: (typeof durations)[number], locale: Locale, timezone: string): string {
  if (duration.id !== "today") return duration[locale];
  const at = `${hourName(4, locale)} ${zoneWords(timezone, locale)}`;
  return locale === "en" ? `${duration.en} (until ${at})` : `${duration.ar} (حتى الساعة ${at})`;
}

/** After a change, read out by screen readers. */
export function savedText(change: StopChange, locale: Locale, booking: boolean): string {
  const name = typeName(change.type, locale, booking);
  if (change.action === "stop") return locale === "en" ? `${name}: stopped.` : `${name}: تم الإيقاف.`;
  return locale === "en" ? `${name}: turned on.` : `${name}: تم التشغيل.`;
}

export function problemText(problem: StopsProblem, locale: Locale, saving: boolean): string {
  const en = locale === "en";
  if (problem === "offline") {
    if (saving) return en ? "No internet connection. Not saved. Try again." : "لا يوجد اتصال بالإنترنت. لم يتم الحفظ. حاول مرة أخرى.";
    return en ? "No internet connection. Orders could not be read." : "لا يوجد اتصال بالإنترنت. تعذرت قراءة حالة الطلبات.";
  }
  if (!saving) return en ? "Orders could not be read." : "تعذرت قراءة حالة الطلبات.";
  return en ? "Not saved. Try again." : "لم يتم الحفظ. حاول مرة أخرى.";
}

export const copy = {
  en: {
    title: "Orders now", stop: "Stop orders", turnOn: "Turn on", saving: "Saving…", what: "What stops?", howLong: "Until when?",
    cancel: "Cancel", retry: "Try again", notLoaded: "Not loaded",
    publishFirst: "Publish your page once. After that you can stop orders.", publish: "Open your page and publish",
    ownerPublishes: "The owner needs to publish the page once from their phone. Then orders can be stopped.",
    turnOnName: (name: string) => `Turn on: ${name}`,
    taking: "Taking orders", chipOpen: (name: string) => `${name}: open. Stop`, chipStopped: (name: string, status: string) => `${name}: ${status}. Turn on`,
  },
  ar: {
    title: "الطلبات الآن", stop: "إيقاف الطلبات", turnOn: "تشغيل", saving: "جارٍ الحفظ…", what: "ما الذي تريد إيقافه؟", howLong: "حتى متى؟",
    cancel: "إلغاء", retry: "حاول مرة أخرى", notLoaded: "لم يتم التحميل",
    publishFirst: "انشر صفحتك مرة واحدة، وبعدها يمكنك إيقاف الطلبات.", publish: "افتح صفحتك وانشرها",
    ownerPublishes: "يجب أن ينشر صاحب المكان الصفحة مرة واحدة من هاتفه، وبعدها يمكن إيقاف الطلبات.",
    turnOnName: (name: string) => `تشغيل: ${name}`,
    taking: "استقبال الطلبات", chipOpen: (name: string) => `${name}: مفتوح. إيقاف`, chipStopped: (name: string, status: string) => `${name}: ${status}. تشغيل`,
  },
};

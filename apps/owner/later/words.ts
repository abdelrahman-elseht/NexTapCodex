// How a booked order's times read: when it is wanted and when to start, on the café's clock, in English and formal Arabic.
import { clockTime } from "@/apps/shared/clock";
import { arCount, enCount } from "@/apps/shared/plural";
import { shownZone } from "../order-history/safety";

type Locale = "en" | "ar";
const dayOf = (at: number, zone: string | undefined) => new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit", ...(zone ? { timeZone: zone } : {}) }).format(at);
const hourOf = (at: number, zone: string | undefined) => Number(new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hourCycle: "h23", ...(zone ? { timeZone: zone } : {}) }).format(at));
/** Before this hour people still say "tonight" for the night that began the evening before. */
const NIGHT_ENDS = 5;

/** "Today, 8:00 PM", "Tonight, 12:00 AM", "Tomorrow, 9:00 AM", "Wed 30, 6:30 PM". Mid-sentence with `low`: "today, 8:00 PM". */
export function dayTime(at: number, now: number, locale: Locale, low = false, zone = shownZone()): string {
  const ar = locale === "ar", time = clockTime(at, locale, zone);
  // whole days between the two calendar days, whatever the clocks did in between
  const days = Math.round((Date.parse(dayOf(at, zone)) - Date.parse(dayOf(now, zone))) / 86_400_000);
  const night = hourOf(at, zone) < NIGHT_ENDS, sinceNoon = hourOf(now, zone) >= NIGHT_ENDS;
  const name = days === 0 ? (ar ? "اليوم" : "Today") : days === 1 && night && sinceNoon ? (ar ? "الليلة" : "Tonight") : days === 1 ? (ar ? "غدًا" : "Tomorrow") : null;
  if (name) return `${low ? name.toLowerCase() : name}${ar ? "، " : ", "}${time}`;
  const day = new Intl.DateTimeFormat(ar ? "ar-EG-u-nu-latn" : "en-GB", { weekday: ar ? "long" : "short", ...(zone ? { timeZone: zone } : {}) }).format(at);
  const date = new Intl.DateTimeFormat(ar ? "ar-EG-u-nu-latn" : "en-GB", { day: "numeric", ...(Math.abs(days) > 6 ? { month: "short" } : {}), ...(zone ? { timeZone: zone } : {}) }).format(at);
  return `${day} ${date}${ar ? "، " : ", "}${time}`;
}

const minutes = (n: number, ar: boolean) => ar ? arCount(n, ["دقيقة واحدة", "دقيقتين", "دقائق", "دقيقة"]) : `${n} min`;

/** "Starts in 45 min", "Starts tomorrow, 8:45 AM". */
export function startsText(start: number, now: number, locale: Locale): string {
  const ar = locale === "ar", left = Math.ceil((start - now) / 60_000);
  if (left <= 0) return ar ? "حان وقت التحضير" : "Time to start";
  return left <= 90 ? (ar ? `يبدأ بعد ${minutes(left, ar)}` : `Starts in ${minutes(left, ar)}`) : ar ? `يبدأ ${dayTime(start, now, locale, true)}` : `Starts ${dayTime(start, now, locale, true)}`;
}

export const dueLine = (due: number, now: number, locale: Locale) => locale === "ar" ? `مطلوب ${dayTime(due, now, locale)}` : `Due ${dayTime(due, now, locale, true)}`;

export const lateLine = (start: number, now: number, locale: Locale) => {
  const n = Math.floor((now - start) / 60_000);
  return locale === "ar" ? `كان يجب أن يبدأ منذ ${minutes(n, true)}` : `It should have started ${enCount(n, "minute")} ago`;
};

export const laterWords = (ar: boolean) => (ar ? {
  title: "حان وقت التحضير", start: "ابدأ التحضير", startNow: "ابدأ التحضير الآن", remind: "سنذكّرك عندما يحين الوقت.", onTime: "ابدأ الآن ليصل في موعده", readyOnTime: "ابدأ الآن ليجهز في موعده",
  notSaved: "لم يُحفظ. حاول مرة أخرى.", gone: "لم يعد هذا الطلب في انتظار البدء.", booked: "محجوز",
} : {
  title: "Time to start", start: "Start making", startNow: "Start making it now", remind: "We remind you when it is time.", onTime: "Start now to have it there on time", readyOnTime: "Start now to have it ready on time",
  notSaved: "Not saved. Try again.", gone: "This order no longer waits to be started.", booked: "Booked",
});

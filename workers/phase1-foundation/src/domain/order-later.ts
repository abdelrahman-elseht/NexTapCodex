// Owns orders for a later time (owner, Dec 28): the owner's settings for delivery and pickup orders (who confirms them, how far ahead a
// guest can book, how long a delivery takes), whether one asked-for time can be taken, and when staff must start on it.
// The hours are the one rule's (order-rule.ts) on the published plan. What the order book does with a booked order is order-book-later.ts.
// Pure, no server-only imports: the owner app uses the settings too.
//
// Map: OrderRemote, parseOrderRemote, orderRemoteOr, orderRemoteOf, laterOrder, laterRefused, cafeInstant, cafeTimeWords.
import { DomainError } from "./errors";
import { activeStops } from "./order-stops";
import { siteOrderRule, type OrderPlan } from "./order-rule";

/** via: the cashier app confirms delivery and pickup, or WhatsApp does as before. days: how many days a guest can book into, today
 * included; 0 is off. trip: minutes a delivery needs after it is made, so staff start that much earlier. */
export type OrderRemote = { via: "app" | "whatsapp"; days: number; trip: number };
export const LATER_DAYS = [0, 1, 3, 7] as const;
export const TRIP_MIN = 5;
export const TRIP_MAX = 180;
/** Owner, Dec 28: the cashier app, a week ahead, 15 minutes on the way. */
export const ORDER_REMOTE_DEFAULT: OrderRemote = { via: "app", days: 7, trip: 15 };
/** Preparation when neither the items nor the café have a time. */
const PREP_UNKNOWN = 15;
const MINUTE = 60_000, DAY = 86_400_000;
/** A closing after midnight still belongs to the evening before, up to this hour. */
const NIGHT_HOURS = 6;

/** The owner's choice as stored on the profile draft; anything else is refused with invalid_order_remote. */
export function parseOrderRemote(value: unknown): OrderRemote {
  if (value === undefined || value === null) return ORDER_REMOTE_DEFAULT;
  const source = value as Partial<OrderRemote>;
  if (typeof value !== "object" || Object.keys(value).some((key) => !["via", "days", "trip"].includes(key)) || (source.via !== "app" && source.via !== "whatsapp")
    || !(LATER_DAYS as readonly unknown[]).includes(source.days) || !Number.isInteger(source.trip) || source.trip! < TRIP_MIN || source.trip! > TRIP_MAX) throw new DomainError("invalid_order_remote", 422);
  return { via: source.via, days: source.days!, trip: source.trip! };
}
/** A stored choice; one that is not valid is the default. */
export function orderRemoteOr(value: unknown): OrderRemote {
  try { return parseOrderRemote(value); } catch { return ORDER_REMOTE_DEFAULT; }
}
/** The published choice as D1 returned it. */
export function orderRemoteOf(json: string | null | undefined): OrderRemote {
  try { return orderRemoteOr(json ? JSON.parse(json) : null); } catch { return ORDER_REMOTE_DEFAULT; }
}

const zones = new Map<string, Intl.DateTimeFormat>();
/** An instant on the café's clock, written as UTC milliseconds. */
function cafeWall(ms: number, zone: string): number {
  let format = zones.get(zone);
  if (!format) zones.set(zone, format = new Intl.DateTimeFormat("en-CA", { timeZone: zone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }));
  const part = Object.fromEntries(format.formatToParts(ms).map(({ type, value }) => [type, Number(value)]));
  return Date.UTC(part.year!, part.month! - 1, part.day!, part.hour!, part.minute!);
}
/** A café time "YYYY-MM-DDTHH:MM" as an instant; null when it is not one. A time the clocks skip is the hour after. */
export function cafeInstant(wall: string, zone: string): number | null {
  const at = /^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(wall) ? Date.parse(`${wall}Z`) : Number.NaN;
  if (Number.isNaN(at) || !new Date(at).toISOString().startsWith(wall)) return null;
  const guess = at + at - cafeWall(at, zone);
  return guess + at - cafeWall(guess, zone);
}

/** An instant as staff read it, in full, so it can never be taken for now: "Wednesday, January 13 at 9:00 AM". */
export const cafeTimeWords = (ms: number, timeZone: string, language: "en" | "ar"): string => new Intl.DateTimeFormat(language === "ar" ? "ar-EG-u-nu-latn" : "en-US",
  { timeZone, weekday: "long", month: "long", day: "numeric", hour: "numeric", minute: "2-digit" }).format(ms).replace(/\s/g, " ");

/** due: when the guest wants it. start: when staff must start, the order's preparation (and the way) before it. remind: when they are
 * told, the opening if the café is closed at the start. */
export type LaterTimes = { due: number; start: number; remind: number };
export type LaterAnswer = { times: LaterTimes | null } | { refused: "off" | "far" | "closed" | "stopped" };

/**
 * Whether an order can be booked for `wall`, café time. `times` null: that time is now or past, so it is an ordinary order, for the caller to
 * check as one. A page with no ordering times (`planJson` null) takes any time, as it does for orders sent now.
 */
export function laterOrder(input: { wall: string; mode: "delivery" | "pickup"; remote: OrderRemote; planJson: string | null | undefined; stopsJson: string | null | undefined;
  timeZone: string;
  /** The food's own preparation time (order-pricing.ts orderPrepMinutes, else the café's default). */ prepMinutes: number | null; now: number }): LaterAnswer {
  const { wall, mode, remote, now } = input;
  let plan: OrderPlan | null = null;
  try { const read = JSON.parse(input.planJson ?? "null") as OrderPlan | null; plan = read && read.on === 1 && typeof read.tz === "string" && read.m ? read : null; } catch { /* as closedOrder: a fault never loses an order */ }
  const zone = plan?.tz ?? input.timeZone, due = cafeInstant(wall, zone);
  if (due === null) return { refused: "closed" };
  if (due <= now) return { times: null };
  if (!remote.days) return { refused: "off" };
  const at = cafeWall(due, zone), today = Math.floor(cafeWall(now, zone) / DAY), ahead = Math.floor(at / DAY) - today;
  if (ahead > remote.days || (ahead === remote.days && at % DAY >= NIGHT_HOURS * 60 * MINUTE)) return { refused: "far" };
  const stop = activeStops(input.stopsJson, now)[mode];
  if (plan && stop && (stop.until === null || stop.until > due)) return { refused: "stopped" };
  // pickup's own rule fits both: judged by the asked-for time, the closing minute included. A live open or closed schedule still counts.
  const own: OrderPlan | null = plan && { on: 1, tz: plan.tz, m: plan.m[mode] ? { pickup: plan.m[mode], dine_in: plan.m[mode] } : {}, ...(plan.o ? { o: plan.o } : {}) };
  if (!siteOrderRule(own, null, "pickup", now, wall).ok) return { refused: "closed" };
  const start = due - ((input.prepMinutes || PREP_UNKNOWN) + (mode === "delivery" ? remote.trip : 0)) * MINUTE;
  // closed when it should start: staff are told as the café opens
  const then = start > now ? siteOrderRule(own, null, "dine_in", start) : null;
  return { times: { due, start, remind: then && !then.ok && then.from !== null && then.from < due ? then.from : start } };
}

const WORDS = {
  en: { delivery: "Delivery", pickup: "Pickup", booking: "Booking", off: "{type} for a later time is off now. Choose as soon as possible.", far: "{type} can't be booked that far ahead. Choose an earlier day.",
    closed: "{type} is closed at that time. Choose another time.", stopped: "{type} is paused for now. Choose a later time, or ask us." },
  ar: { delivery: "التوصيل", pickup: "الاستلام", booking: "الحجز", off: "{type} لوقت لاحق غير متاح الآن. اختر في أقرب وقت.", far: "لا يمكن حجز {type} بعد هذا اليوم. اختر يومًا أقرب.",
    closed: "{type} مغلق في هذا الوقت. اختر وقتًا آخر.", stopped: "{type} متوقف مؤقتًا. اختر وقتًا أبعد، أو اسألنا." },
};
/** The 429 body of a time that can't be taken: `order_limit`, as order-closed.ts, so the page shows `message` and keeps the cart. */
export const laterRefused = (why: "off" | "far" | "closed" | "stopped", mode: "delivery" | "pickup", language: "en" | "ar", booking = false) => {
  const words = WORDS[language];
  return { error: "order_limit" as const, closed: 1 as const, reason: "later" as const, why, opensAt: null, message: words[why].replace("{type}", words[mode === "pickup" && booking ? "booking" : mode]) };
};

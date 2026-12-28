// Owns the order route's one question about ordering times: is the type of this new guest order closed or stopped now, and
// what the guest is told. The decision is the one rule's (order-rule.ts); this module reads the published plan and the
// stored stops, adds the allowance for an order begun just before, and words the answer in the page's language.
// Anything unreadable accepts the order: a fault here must never lose a cafe's orders.
// Excludes the route (routes/pager.ts), which never refuses an order the order book already has, and staff routes (a
// waiter's scan), which never ask.
import { activeStops, BEGUN_BEFORE_MS } from "./order-stops";
import { siteHoursWords, siteOrderRule, type OrderPlan, type OrderType } from "./order-rule";

// A delivery or pickup begun just before is still taken for BEGUN_BEFORE_MS (order-stops.ts). A table order is sent on
// the tap, so it meets a stop at once. The 5 minutes after closing are the rule's own
// (public/profile-assets/site/order-times.js) and are not added here.
export { BEGUN_BEFORE_MS };

/** The 429 body. `order_limit` is what pages already published understand: they show `message` and keep the cart. */
export interface ClosedOrderAnswer {
  error: "order_limit";
  closed: 1;
  reason: "hours" | "stopped" | "pickup";
  /** ms since epoch at which this type is taken again; null when not known, and for 'pickup'. */
  opensAt: number | null;
  message: string;
}

export interface ClosedOrderInput {
  /** The published snapshot's $.profile.orderPlan and the page's page_order_stops row, as D1 returned them. */
  planJson: string | null | undefined;
  stopsJson: string | null | undefined;
  mode: OrderType;
  now: number;
  /** The guest page knows ordering times (it sent t=1). An older page's delivery or pickup still goes to WhatsApp, so it
   * is never refused here: staff would not see an order the shop receives anyway. */
  newPage: boolean;
  /** A new page's pickup time, café time "YYYY-MM-DDTHH:MM"; anything else reads as no time (a booking). */
  pickupAt?: string | undefined;
  /** A new page's pickup with no time, wanted as soon as possible: judged now, as a delivery is. A booking page never says so. */
  soon?: boolean;
  language: "en" | "ar";
  /** A booking page (salon, clinic): its pickup is called a booking. */
  booking?: boolean;
}

// The words the guest page says for the same state (public/profile-assets/site/order-times.js). `lost` opens the answer
// to a delivery or pickup: its guest was on the way to WhatsApp.
const COPY = {
  en: { types: { dine_in: "Table orders", delivery: "Delivery", pickup: "Pickup" }, booking: "Booking", lost: "Your order did not reach the shop. ",
    opens: "{type} {detail}. Your cart is kept.", closed: "{type} is closed now", stoppedUntil: "{type} is paused {detail}", stopped: "{type} is paused for now",
    pickup: "{type} is closed at that time. Choose another time." },
  ar: { types: { dine_in: "الطلب داخل المكان", delivery: "التوصيل", pickup: "الاستلام" }, booking: "الحجز", lost: "طلبك لم يصل إلى المحل. ",
    opens: "{type} {detail}. طلبك محفوظ في السلة.", closed: "{type} مغلق الآن", stoppedUntil: "{type} متوقف مؤقتًا {detail}", stopped: "{type} متوقف مؤقتًا",
    pickup: "{type} مغلق في هذا الوقت. اختر وقتًا آخر." },
};

const record = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === "object" && !Array.isArray(value);

/** Throws on anything the rule could misread as closed. */
function readPlan(json: string): OrderPlan & { at?: number } {
  const plan: unknown = JSON.parse(json);
  if (!record(plan) || plan.on !== 1 || typeof plan.tz !== "string" || !record(plan.m)
    || !Object.values(plan.m).every((type) => record(type) && Array.isArray(type.w) && Array.isArray(type.x))) throw new TypeError("order plan");
  return plan as unknown as OrderPlan & { at?: number };
}

function pickupTime(value: string | undefined): string | undefined {
  if (!value || !/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(value)) return undefined;
  const ms = Date.parse(`${value}Z`);
  return !Number.isNaN(ms) && new Date(ms).toISOString().startsWith(value) ? value : undefined;
}

/** The answer that refuses this new order, or null to take it. */
export function closedOrder(input: ClosedOrderInput): ClosedOrderAnswer | null {
  const { mode, now, language } = input;
  const remote = mode !== "dine_in";
  // No plan is a page published before ordering times: nothing is refused, stops included.
  if (!input.planJson || (remote && !input.newPage)) return null;
  try {
    const plan = readPlan(input.planJson);
    if (input.stopsJson && !record(JSON.parse(input.stopsJson))) throw new TypeError("order stops");
    const stops = activeStops(input.stopsJson, now);
    const stop = stops[mode];
    if (remote && stop && now - stop.from < BEGUN_BEFORE_MS) delete stops[mode];
    const at = mode === "pickup" ? pickupTime(input.pickupAt) : undefined;
    const result = mode === "pickup" && input.soon && !at ? siteOrderRule({ ...plan, m: plan.m.pickup ? { dine_in: plan.m.pickup } : {} }, stops.pickup ? { dine_in: stops.pickup } : {}, "dine_in", now)
      : siteOrderRule(plan, stops, mode, now, at);
    if (result.ok || !result.why) return null;
    if (remote && result.why !== "stopped" && now - (plan.at ?? 0) < BEGUN_BEFORE_MS) return null;
    const copy = COPY[language], { state } = result;
    const detail = state.at === null ? "" : siteHoursWords(state, language).detail;
    let line = result.why === "pickup" ? copy.pickup
      : !detail ? (result.why === "stopped" ? copy.stopped : copy.closed)
      : result.why === "stopped" && state.open ? copy.stoppedUntil : copy.opens;
    // "Table orders" are many
    if (!remote) line = line.replace("{type} is", "{type} are");
    const name = mode === "pickup" && input.booking ? copy.booking : copy.types[mode];
    return { error: "order_limit", closed: 1, reason: result.why, opensAt: result.from,
      message: (remote ? copy.lost : "") + line.replace("{type}", name).replace("{detail}", remote ? detail : detail.replace("opens", "open")) };
  } catch (error) {
    console.warn("order_times_unreadable", error instanceof Error ? error.name : "unknown");
    return null;
  }
}

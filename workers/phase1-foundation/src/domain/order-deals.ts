// Owns the owner-made checkout offers of a page (profile-view field `orderDeals`): free delivery and buy-X-get-Y-free,
// each switched on or off, with optional first and last day, week days, a minimum order and (buy-get) the products it covers.
// Owns their validation and the "is it on today" rule. Excludes the cart math (public/profile-assets/site/cart-order.js
// `amounts`, which mirrors dealIsLive) and the owner editor (apps/owner/screens/live-editor/editors/order-deals-editor.tsx).
// No server cost: deals ride in the published page data and the guest's phone applies them at checkout.
import { DomainError } from "./errors";

export const ORDER_DEAL_KINDS = ["free_delivery", "buy_get"] as const;
export type OrderDealKind = (typeof ORDER_DEAL_KINDS)[number];

export type OrderDeal = {
  id: string;
  kind: OrderDealKind;
  /** The owner's switch; an off deal is kept but never applies. */
  on: boolean;
  /** First and last day (YYYY-MM-DD, inclusive), read on the guest's phone in its own date. */
  from?: string;
  to?: string;
  /** Week days it runs, 0 Sunday to 6 Saturday; absent means every day. */
  days?: number[];
  /** The order subtotal (after item offers) must reach this, in minor units. */
  minSubtotalMinor?: number;
  /** buy_get only: the products it covers; buying `buy` of them makes the next `get` free (the cheapest go free). */
  productIds?: string[];
  buy?: number;
  get?: number;
};

export const MAX_ORDER_DEALS = 10;
export const MAX_DEAL_PRODUCTS = 50;
const MAX_MINOR = 100_000_000;
const DATE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const ID = /^[a-z0-9-]{1,24}$/;

const isCount = (value: unknown) => Number.isInteger(value) && (value as number) >= 1 && (value as number) <= 9;

/** Throws invalid_order_deals (422) unless value is absent or a valid deal list. */
export function validateOrderDeals(value: unknown): asserts value is OrderDeal[] | undefined {
  if (value === undefined) return;
  const fail = (): never => { throw new DomainError("invalid_order_deals", 422); };
  if (!Array.isArray(value) || value.length > MAX_ORDER_DEALS) fail();
  const ids = new Set<string>();
  for (const entry of value as unknown[]) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) fail();
    const deal = entry as Record<string, unknown>;
    const buyGet = deal.kind === "buy_get";
    const allowed = ["id", "kind", "on", "from", "to", "days", "minSubtotalMinor", ...(buyGet ? ["productIds", "buy", "get"] : [])];
    if (Object.keys(deal).some((key) => !allowed.includes(key))) fail();
    if (typeof deal.id !== "string" || !ID.test(deal.id) || ids.has(deal.id)) fail();
    ids.add(deal.id as string);
    if (!(ORDER_DEAL_KINDS as readonly unknown[]).includes(deal.kind) || typeof deal.on !== "boolean") fail();
    for (const key of ["from", "to"] as const) if (deal[key] !== undefined && (typeof deal[key] !== "string" || !DATE.test(deal[key] as string))) fail();
    if (deal.from !== undefined && deal.to !== undefined && (deal.from as string) > (deal.to as string)) fail();
    if (deal.days !== undefined) {
      const days = deal.days;
      if (!Array.isArray(days) || days.length < 1 || days.length > 7 || new Set(days).size !== days.length
        || days.some((day) => !Number.isInteger(day) || day < 0 || day > 6)) fail();
    }
    if (deal.minSubtotalMinor !== undefined && (!Number.isInteger(deal.minSubtotalMinor)
      || (deal.minSubtotalMinor as number) <= 0 || (deal.minSubtotalMinor as number) > MAX_MINOR)) fail();
    if (buyGet) {
      const products = deal.productIds;
      if (!isCount(deal.buy) || !isCount(deal.get) || !Array.isArray(products) || products.length < 1 || products.length > MAX_DEAL_PRODUCTS
        || products.some((id) => typeof id !== "string" || !id.trim() || id.length > 64) || new Set(products).size !== products.length) fail();
    }
  }
}

/** The phone's local date as YYYY-MM-DD (the cart reads it the same way). */
export function localDay(now: Date): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

const WEEK_DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
/** The date and week day (0 Sun..6 Sat) at now: in the page's time zone when given (the server's check, Africa/Cairo when the
 * zone is unknown), else on the device clock (the cart's rule). */
function dayAt(now: Date, timeZone?: string): { day: string; weekday: number } {
  if (!timeZone) return { day: localDay(now), weekday: now.getDay() };
  const format = (zone: string) => Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit", weekday: "short" })
    .formatToParts(now).map((part) => [part.type, part.value]));
  let parts: Record<string, string>;
  try { parts = format(timeZone); } catch { parts = format("Africa/Cairo"); }
  return { day: `${parts.year}-${parts.month}-${parts.day}`, weekday: WEEK_DAYS.indexOf(parts.weekday ?? "") };
}

/** True when the deal is on and today falls inside its dates and week days. The cart's liveDeals uses the same rule on the
 * phone's clock; the order route passes the page's time zone so a phone's wrong date cannot turn an offer on. */
export function dealIsLive(deal: OrderDeal, now: Date, timeZone?: string): boolean {
  const { day, weekday } = dayAt(now, timeZone);
  return deal.on && (!deal.from || deal.from <= day) && (!deal.to || day <= deal.to) && (!deal.days || deal.days.includes(weekday));
}

/** True when the deal can never apply again (its last day has passed). */
export function dealHasEnded(deal: OrderDeal, now: Date): boolean {
  return Boolean(deal.to && deal.to < localDay(now));
}

const OFFER_WORDS = {
  en: { free_delivery: "Free delivery", buy_get: "Buy {b} get {g} free" },
  ar: { free_delivery: "توصيل مجاني", buy_get: "اشترِ {b} واحصل على {g} مجانًا" },
} as const;

/**
 * The staff lines for the offers a guest's order claims (deal ids), checked on the server: only a published deal that is
 * live today in the page's time zone, and free delivery only on a delivery order. Anything else is dropped, so a guest who
 * edits the request cannot show staff an offer the owner did not publish. The lines carry no amount: the guest never
 * sends prices, so staff apply the named offer to the order themselves.
 */
export function verifiedOfferLines(published: unknown, ids: readonly string[], input: { mode: "dine_in" | "delivery" | "pickup"; now: Date; timeZone: string; language: "en" | "ar" }): string[] {
  let deals: OrderDeal[] = [];
  try { validateOrderDeals(published); deals = published ?? []; } catch { return []; }
  const words = OFFER_WORDS[input.language] ?? OFFER_WORDS.en;
  return [...new Set(ids)].flatMap((id) => {
    const deal = deals.find((candidate) => candidate.id === id);
    if (!deal || !dealIsLive(deal, input.now, input.timeZone) || (deal.kind === "free_delivery" && input.mode !== "delivery")) return [];
    return [words[deal.kind].replace("{b}", String(deal.buy ?? 1)).replace("{g}", String(deal.get ?? 1))];
  });
}

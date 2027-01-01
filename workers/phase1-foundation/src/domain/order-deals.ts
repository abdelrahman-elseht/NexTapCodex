// Owns the owner-made checkout offers of a page (profile-view field `orderDeals`), built from conditions and a reward.
// Conditions: switched on, first and last day, week days, an hour window, order types and a minimum order. Rewards: free
// delivery; buy X of some items and get Y of the same or other items free or at a percent off (buy 0 discounts the get items
// themselves, e.g. happy hour); or a percent or amount off the whole order. An optional owner name replaces the made-up label, and
// may carry the other language's name beside it (`i18n`, the shape of profile-translations.ts, which puts it on that page).
// Owns their validation and the "is it on now" rule. Excludes the cart math (public/profile-assets/site/cart-order.js
// `amounts`, which mirrors dealIsLive) and the owner screens (apps/owner/screens/live-editor/checkout-offers/).
// No server cost: deals ride in the published page data and the guest's phone applies them at checkout.
import { DomainError } from "./errors";

export const ORDER_DEAL_KINDS = ["free_delivery", "buy_get", "order_off"] as const;
export type OrderDealKind = (typeof ORDER_DEAL_KINDS)[number];
export const ORDER_DEAL_MODES = ["dine_in", "delivery", "pickup"] as const;
export type OrderDealMode = (typeof ORDER_DEAL_MODES)[number];

export type OrderDeal = {
  id: string;
  kind: OrderDealKind;
  /** The owner's switch; an off deal is kept but never applies. */
  on: boolean;
  /** The owner's own name for the offer (page language), shown in the cart and to staff instead of the made-up label. */
  name?: string;
  /** The same name in the other language; the page in that language, and lines written in it, use it. */
  i18n?: Partial<Record<"en" | "ar", { name?: string }>>;
  /** First and last day (YYYY-MM-DD, inclusive), read on the guest's phone in its own date. */
  from?: string;
  to?: string;
  /** Week days it runs, 0 Sunday to 6 Saturday; absent means every day. */
  days?: number[];
  /** Minutes after midnight [start, end): 15:00 to 17:00 is [900, 1020]; a start after the end runs past midnight, and the
   * hours after midnight still count as the day it started on (`days`, `from`, `to`). */
  hours?: [number, number];
  /** Order types it applies to; absent means all. */
  modes?: OrderDealMode[];
  /** The order must reach this, in minor units. Whole-order discounts and free delivery count the cart after item offers;
   * an item offer (buy_get) counts the cart before item offers unless `minAfterOffers` (owner decision 2026-12-15). */
  minSubtotalMinor?: number;
  /** buy_get with a minimum only: the owner's "Count the total after other discounts" box. The minimum then counts the cart
   * after the other item offers (the cart applies these offers after all the others), not before them. */
  minAfterOffers?: true;
  /** buy_get: the items that count; buying `buy` of them gives the next `get` free or `pct` off (the cheapest go first).
   * With `freeIds` the given items are those other items. With buy 0 the reward needs nothing bought: up to `get`
   * units of the items (every unit when get is 0) are discounted. */
  productIds?: string[];
  freeIds?: string[];
  /** buy_get: a choice saved instead of productIds or freeIds: the whole menu, or every item of these categories, items
   * added later included. The ids are filled in from the menu when the page is drawn and when an order is priced
   * (resolveDealItems); the filled list is never stored. */
  allItems?: true;
  categoryIds?: string[];
  freeAllItems?: true;
  freeCategoryIds?: string[];
  buy?: number;
  get?: number;
  /** buy_get: percent off the given units, 1 to 99 (absent means free); order_off: percent off the order, 1 to 90. */
  pct?: number;
  /** order_off: an amount off the order in minor units (instead of pct). */
  amountMinor?: number;
};

export const MAX_ORDER_DEALS = 20;
export const MAX_DEAL_PRODUCTS = 50;
export const MAX_DEAL_NAME = 40;
/** Most units bought or given in one buy_get offer, and the biggest percent off a whole order. */
export const MAX_DEAL_UNITS = 9;
export const MAX_ORDER_OFF_PCT = 90;
const MAX_MINOR = 100_000_000;
const DATE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const ID = /^[a-z0-9-]{1,24}$/;

const isInt = (value: unknown, min: number, max: number) => Number.isInteger(value) && (value as number) >= min && (value as number) <= max;
const isIdList = (value: unknown) => Array.isArray(value) && value.length >= 1 && value.length <= MAX_DEAL_PRODUCTS
  && value.every((id) => typeof id === "string" && id.trim() !== "" && id.length <= 64) && new Set(value).size === value.length;

const isName = (value: unknown) => typeof value === "string" && value.trim() !== "" && value === value.trim() && value.length <= MAX_DEAL_NAME;
const isRecord = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === "object" && !Array.isArray(value);
/** `i18n` holds a name per language and nothing else. */
const isOtherNames = (value: unknown) => isRecord(value) && Object.entries(value).every(([language, texts]) => (language === "en" || language === "ar")
  && isRecord(texts) && Object.entries(texts).every(([field, text]) => field === "name" && isName(text)));

const KEYS: Record<OrderDealKind, string[]> = {
  free_delivery: [],
  buy_get: ["productIds", "freeIds", "allItems", "categoryIds", "freeAllItems", "freeCategoryIds", "buy", "get", "pct", "minAfterOffers"],
  order_off: ["pct", "amountMinor"],
};

/** Throws invalid_order_deals (422) unless value is absent or a valid deal list. */
export function validateOrderDeals(value: unknown): asserts value is OrderDeal[] | undefined {
  if (value === undefined) return;
  const fail = (): never => { throw new DomainError("invalid_order_deals", 422); };
  if (!Array.isArray(value) || value.length > MAX_ORDER_DEALS) fail();
  const ids = new Set<string>();
  for (const entry of value as unknown[]) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) fail();
    const deal = entry as Record<string, unknown>;
    if (!(ORDER_DEAL_KINDS as readonly unknown[]).includes(deal.kind) || typeof deal.on !== "boolean") fail();
    const kind = deal.kind as OrderDealKind;
    const allowed = ["id", "kind", "on", "name", "i18n", "from", "to", "days", "hours", "modes", "minSubtotalMinor", ...KEYS[kind]];
    if (Object.keys(deal).some((key) => !allowed.includes(key))) fail();
    if (typeof deal.id !== "string" || !ID.test(deal.id) || ids.has(deal.id)) fail();
    ids.add(deal.id as string);
    if (deal.name !== undefined && !isName(deal.name)) fail();
    if (deal.i18n !== undefined && !isOtherNames(deal.i18n)) fail();
    for (const key of ["from", "to"] as const) if (deal[key] !== undefined && (typeof deal[key] !== "string" || !DATE.test(deal[key] as string))) fail();
    if (deal.from !== undefined && deal.to !== undefined && (deal.from as string) > (deal.to as string)) fail();
    if (deal.days !== undefined) {
      const days = deal.days;
      if (!Array.isArray(days) || days.length < 1 || days.length > 7 || new Set(days).size !== days.length
        || days.some((day) => !isInt(day, 0, 6))) fail();
    }
    if (deal.hours !== undefined) {
      const hours = deal.hours;
      if (!Array.isArray(hours) || hours.length !== 2 || !hours.every((minute) => isInt(minute, 0, 1439)) || hours[0] === hours[1]) fail();
    }
    if (deal.modes !== undefined) {
      const modes = deal.modes;
      if (!Array.isArray(modes) || modes.length < 1 || modes.length > 3 || new Set(modes).size !== modes.length
        || modes.some((mode) => !(ORDER_DEAL_MODES as readonly unknown[]).includes(mode))) fail();
      if (kind === "free_delivery" && !(modes as unknown[]).includes("delivery")) fail();
    }
    if (deal.minSubtotalMinor !== undefined && !isInt(deal.minSubtotalMinor, 1, MAX_MINOR)) fail();
    if (kind === "buy_get") {
      if (!isInt(deal.buy, 0, MAX_DEAL_UNITS) || !isInt(deal.get, deal.buy === 0 ? 0 : 1, MAX_DEAL_UNITS)) fail();
      // the items are said one way: a list, the whole menu or categories
      const sides = [["productIds", "allItems", "categoryIds"], ["freeIds", "freeAllItems", "freeCategoryIds"]] as const;
      const [bought, given] = sides.map(([list, all, categories]) => {
        if (deal[list] !== undefined && !isIdList(deal[list])) fail();
        if (deal[all] !== undefined && deal[all] !== true) fail();
        if (deal[categories] !== undefined && !isIdList(deal[categories])) fail();
        return [list, all, categories].filter((key) => deal[key] !== undefined).length;
      });
      if (bought !== 1 || given! > 1 || (given === 1 && deal.buy === 0) || (deal.allItems && deal.freeAllItems)) fail();
      if (deal.pct !== undefined && !isInt(deal.pct, 1, 99)) fail();
      if (deal.minAfterOffers !== undefined && (deal.minAfterOffers !== true || deal.minSubtotalMinor === undefined)) fail();
      const both = (a: unknown, b: unknown) => Array.isArray(a) && Array.isArray(b) && b.some((id) => a.includes(id));
      if (both(deal.productIds, deal.freeIds) || both(deal.categoryIds, deal.freeCategoryIds)) fail();
    }
    if (kind === "order_off" && (deal.pct === undefined) === (deal.amountMinor === undefined)) fail();
    if (kind === "order_off" && deal.pct !== undefined && !isInt(deal.pct, 1, MAX_ORDER_OFF_PCT)) fail();
    if (kind === "order_off" && deal.amountMinor !== undefined && !isInt(deal.amountMinor, 1, MAX_MINOR)) fail();
  }
}

type MenuProduct = { id: string; categoryIds?: readonly string[] | undefined };

/** True when the offer says its items as the whole menu or as categories, so the ids come from the menu. */
export const dealUsesMenu = (deal: OrderDeal): boolean => Boolean(deal.allItems || deal.categoryIds || deal.freeAllItems || deal.freeCategoryIds);

/**
 * The offers with their item ids filled in from the menu, for the guest page and for pricing an order: both must read the
 * same ids, so both use this. An offer that lists its items one by one is returned as it is. When the items bought and the
 * items given meet, the narrower choice keeps them (one by one, then categories, then the whole menu), so "buy any coffee
 * or anything else, get a cookie" never gives the cookie for a cookie. An offer with no item left to buy or give is left out.
 */
export function resolveDealItems(deals: readonly OrderDeal[], menu: readonly MenuProduct[]): OrderDeal[] {
  const side = (list: string[] | undefined, all: true | undefined, categories: string[] | undefined) => {
    if (all) return { ids: menu.map((product) => product.id), breadth: 2 };
    if (categories) return { ids: menu.filter((product) => product.categoryIds?.some((id) => categories.includes(id))).map((product) => product.id), breadth: 1 };
    return list ? { ids: list, breadth: 0 } : null;
  };
  return deals.flatMap((deal) => {
    if (!dealUsesMenu(deal)) return [deal];
    const { allItems, categoryIds, freeAllItems, freeCategoryIds, ...rest } = deal;
    const bought = side(deal.productIds, allItems, categoryIds), given = side(deal.freeIds, freeAllItems, freeCategoryIds);
    let productIds = bought?.ids ?? [], freeIds = given?.ids;
    if (bought && given) {
      if (bought.breadth >= given.breadth) productIds = productIds.filter((id) => !given.ids.includes(id));
      else freeIds = given.ids.filter((id) => !productIds.includes(id));
    }
    if (!productIds.length || (freeIds && !freeIds.length)) return [];
    return [{ ...rest, productIds, ...(freeIds ? { freeIds } : {}) }];
  });
}

/**
 * The page's stacking choice (profile-view field `orderDealsBestOnly`): absent means whole-order discounts (order_off) add up,
 * true means only the biggest live one applies. Item offers and free delivery apply on top either way.
 */
export function validateOrderDealsBestOnly(value: unknown): asserts value is boolean | undefined {
  if (value !== undefined && typeof value !== "boolean") throw new DomainError("invalid_order_deals", 422);
}

/** The phone's local date as YYYY-MM-DD (the cart reads it the same way). */
export function localDay(now: Date): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

const WEEK_DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
/** The date and week day (0 Sun..6 Sat) at now: in the page's time zone when given (the server's check, Africa/Cairo when the
 * zone is unknown), else on the device clock (the cart's rule). */
function dayAt(now: Date, timeZone?: string): { day: string; weekday: number; minute: number } {
  if (!timeZone) return { day: localDay(now), weekday: now.getDay(), minute: now.getHours() * 60 + now.getMinutes() };
  const format = (zone: string) => Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit", weekday: "short",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(now).map((part) => [part.type, part.value]));
  let parts: Record<string, string>;
  try { parts = format(timeZone); } catch { parts = format("Africa/Cairo"); }
  return { day: `${parts.year}-${parts.month}-${parts.day}`, weekday: WEEK_DAYS.indexOf(parts.weekday ?? ""), minute: Number(parts.hour) % 24 * 60 + Number(parts.minute) };
}

/** True when minute falls in the [start, end) window; a start after the end runs past midnight. */
export function inHours(hours: readonly [number, number] | undefined, minute: number): boolean {
  if (!hours) return true;
  const [start, end] = hours;
  return start < end ? start <= minute && minute < end : start <= minute || minute < end;
}

const pastMidnight = (deal: OrderDeal): boolean => Boolean(deal.hours && deal.hours[0] > deal.hours[1]);

/** True when the deal is on, now falls inside its dates, week days and hours, and (when given) the order type is one of its
 * types. The cart's liveDeals uses the same rule on the phone's clock; the order route passes the page's time zone so a
 * phone's wrong clock cannot turn an offer on. */
export function dealIsLive(deal: OrderDeal, now: Date, timeZone?: string, mode?: OrderDealMode): boolean {
  const at = dayAt(now, timeZone), { minute } = at;
  // after midnight, an offer that runs past it is still the evening before's: its week day and dates are the ones it started on
  const night = pastMidnight(deal) && minute < deal.hours![1];
  const day = night ? new Date(Date.parse(at.day) - 86_400_000).toISOString().slice(0, 10) : at.day, weekday = night ? (at.weekday + 6) % 7 : at.weekday;
  return deal.on && (!deal.from || deal.from <= day) && (!deal.to || day <= deal.to) && (!deal.days || deal.days.includes(weekday))
    && inHours(deal.hours, minute) && (!mode || !deal.modes || deal.modes.includes(mode));
}

/** The deals in the order the cart applies them: item offers whose minimum counts after other discounts (`minAfterOffers`)
 * go last, so every other item offer is already taken off when their minimum is checked; the rest keep the owner's order. */
export function minAfterOffersLast(deals: readonly OrderDeal[]): OrderDeal[] {
  return [...deals.filter((deal) => !deal.minAfterOffers), ...deals.filter((deal) => deal.minAfterOffers)];
}

/** True when the deal can never apply again: its last day has passed, and for one that runs past midnight the day after it too. */
export function dealHasEnded(deal: OrderDeal, now: Date): boolean {
  return Boolean(deal.to && deal.to < localDay(pastMidnight(deal) ? new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1) : now));
}

const OFFER_WORDS = {
  en: { free_delivery: "Free delivery", buy_get: "Buy {b} get {g} free", order_off: "Discount" },
  ar: { free_delivery: "توصيل مجاني", buy_get: "اشترِ {b} واحصل على {g} مجانًا", order_off: "خصم" },
} as const;

/** The made-up name of a deal when the owner gave none; the cart's dealLabel follows the same rule. */
export function dealLabel(deal: OrderDeal, language: "en" | "ar"): string {
  // `i18n` first: a page shown first in the other language holds that name in `name` and the page's own here
  const own = deal.i18n?.[language]?.name ?? deal.name;
  if (own) return own;
  const words = OFFER_WORDS[language] ?? OFFER_WORDS.en;
  if (deal.kind === "free_delivery" || (deal.kind === "buy_get" && deal.buy && !deal.pct)) {
    return words[deal.kind].replace("{b}", String(deal.buy ?? 1)).replace("{g}", String(deal.get ?? 1));
  }
  return words.order_off + (deal.pct ? ` ${deal.pct}%` : "");
}

/**
 * The staff lines for the offers a guest's order claims (deal ids), checked on the server: only a published deal that is
 * live now in the page's time zone for the order's type, and free delivery only on a delivery order. Anything else is dropped, so a guest who
 * edits the request cannot show staff an offer the owner did not publish. The lines carry no amount: the guest never
 * sends prices, so staff apply the named offer to the order themselves.
 */
export function verifiedOfferLines(published: unknown, ids: readonly string[], input: { mode: "dine_in" | "delivery" | "pickup"; now: Date; timeZone: string; language: "en" | "ar" }): string[] {
  let deals: OrderDeal[] = [];
  try { validateOrderDeals(published); deals = published ?? []; } catch { return []; }
  return [...new Set(ids)].flatMap((id) => {
    const deal = deals.find((candidate) => candidate.id === id);
    if (!deal || !dealIsLive(deal, input.now, input.timeZone, input.mode) || (deal.kind === "free_delivery" && input.mode !== "delivery")) return [];
    return [dealLabel(deal, input.language)];
  });
}

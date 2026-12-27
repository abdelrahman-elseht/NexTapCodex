// Owns the owner's offer builder model: the editable draft of a checkout offer (conditions and a reward), turning it into the
// stored OrderDeal (or the reason it is not complete), the ready-made shortcuts that fill a new draft, and the plain sentence
// that says what an offer does. Excludes the screens (../checkout-offers/), validation and the "on now" rule (Worker
// domain/order-deals.ts) and the cart math (public site cart-order.js).
import { MAX_DEAL_PRODUCTS, validateOrderDeals, type OrderDeal, type OrderDealKind, type OrderDealMode } from "@/workers/phase1-foundation/src/domain/order-deals";
import { readHundredths, readWhole } from "@/apps/owner/number-text";
import { wallTime } from "@/apps/shared/clock";
import { pick, type Locale } from "../copy";

export type ItemScope = "items" | "categories" | "all";
/** One side of an item offer: what must be bought, or what is given. */
export type ItemSide = { scope: ItemScope; ids: string[]; categoryIds: string[] };
export const boughtSide = (draft: DealDraft): ItemSide => ({ scope: draft.scope, ids: draft.productIds, categoryIds: draft.categoryIds });
export const givenSide = (draft: DealDraft): ItemSide => ({ scope: draft.freeScope, ids: draft.freeIds, categoryIds: draft.freeCategoryIds });
export const sideChosen = (side: ItemSide) => side.scope === "all" || (side.scope === "categories" ? side.categoryIds : side.ids).length > 0;
type MenuProduct = { id: string; categoryIds?: readonly string[] | undefined };
/** The item ids a side stands for on this menu. */
export const sideMembers = (side: ItemSide, menu: readonly MenuProduct[]): string[] => side.scope === "items" ? side.ids
  : menu.filter((product) => side.scope === "all" || product.categoryIds?.some((id) => side.categoryIds.includes(id))).map((product) => product.id);

/** What the owner types; numbers and times stay text until the offer is complete. */
export type DealDraft = {
  id: string; kind: OrderDealKind; on: boolean; name: string; from: string; to: string; days: string[];
  hourFrom: string; hourTo: string; modes: OrderDealMode[]; min: string;
  /** buy_get with a minimum: "Count the total after other discounts" (unticked: the minimum counts the cart before item offers). */
  minAfter: boolean;
  /** buy_get: the items that count, how many to buy (0 = nothing needed) and how many they get (0 with buy 0 = every unit). */
  productIds: string[]; buy: string; get: string;
  /** buy_get: give other items (freeIds) instead of more of the same; free or a percent off. */
  other: boolean; freeIds: string[]; free: boolean; pct: string;
  /** buy_get: how the items bought and the items given are said: one by one (productIds, freeIds), the whole menu or
   * categories. Only the choice in use is saved. */
  scope: ItemScope; categoryIds: string[]; freeScope: ItemScope; freeCategoryIds: string[];
  /** order_off: a percent or an amount off the whole order. */
  offBy: "pct" | "amount"; off: string;
};

export const SHORTCUTS = [
  "free_delivery", "buy_get", "buy_other", "second_half", "items_off", "happy_hour", "order_pct", "order_amount", "free_gift", "pickup_off", "blank",
] as const;
export type Shortcut = (typeof SHORTCUTS)[number];

export const SHORTCUT_LABELS: Record<Shortcut, [string, string]> = {
  free_delivery: ["Free delivery", "توصيل مجاني"],
  buy_get: ["Buy 2, get 1 free", "اشترِ 2 واحصل على 1 مجانًا"],
  buy_other: ["Buy one, get another item free", "اشترِ واحصل على منتج آخر مجانًا"],
  second_half: ["Second one at half price", "الثاني بنصف السعر"],
  items_off: ["Percent off some items", "خصم نسبة على منتجات"],
  happy_hour: ["Happy hour", "ساعة الخصم"],
  order_pct: ["Percent off the order", "خصم نسبة على الطلب"],
  order_amount: ["Amount off from a set total", "خصم مبلغ من حد معين"],
  free_gift: ["Free gift from a set total", "هدية مجانية من حد معين"],
  pickup_off: ["Pickup discount", "خصم الاستلام"],
  blank: ["Start from scratch", "ابدأ من الصفر"],
};

const BLANK: Omit<DealDraft, "id"> = {
  kind: "buy_get", on: true, name: "", from: "", to: "", days: [], hourFrom: "", hourTo: "", modes: [], min: "", minAfter: false,
  productIds: [], buy: "1", get: "1", other: false, freeIds: [], free: true, pct: "", offBy: "pct", off: "",
  scope: "items", categoryIds: [], freeScope: "items", freeCategoryIds: [],
};

/** A new draft filled by a shortcut; the owner then picks items and changes any value. */
export function draftFromShortcut(shortcut: Shortcut, id: string): DealDraft {
  const base = { ...BLANK, id };
  const fill: Record<Shortcut, Partial<DealDraft>> = {
    free_delivery: { kind: "free_delivery", min: "200" },
    buy_get: { buy: "2", get: "1" },
    buy_other: { other: true },
    second_half: { free: false, pct: "50" },
    items_off: { buy: "0", get: "0", free: false, pct: "20" },
    happy_hour: { kind: "order_off", off: "20", hourFrom: "15:00", hourTo: "17:00" },
    order_pct: { kind: "order_off", off: "10", min: "300" },
    order_amount: { kind: "order_off", offBy: "amount", off: "50", min: "500" },
    free_gift: { buy: "0", get: "1", min: "400" },
    pickup_off: { kind: "order_off", off: "10", modes: ["pickup"] },
    blank: {},
  };
  return { ...base, ...fill[shortcut] };
}

const toTime = (minute: number) => `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;

/** A happy hour on one week day between two hours (0 to 24), as Sales asks for it: the percent is left for the owner. */
export function dayDraft(start: { weekday: number; from: number; to: number }, id: string): DealDraft {
  return { ...draftFromShortcut("happy_hour", id), days: [String(start.weekday)],
    hourFrom: toTime(start.from * 60), hourTo: toTime(start.to % 24 * 60), off: "" };
}
const fromTime = (text: string) => {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(text);
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
};

export function draftOf(deal: OrderDeal): DealDraft {
  return {
    ...BLANK, id: deal.id, kind: deal.kind, on: deal.on, name: deal.name ?? "", from: deal.from ?? "", to: deal.to ?? "",
    days: (deal.days ?? []).map(String), hourFrom: deal.hours ? toTime(deal.hours[0]) : "", hourTo: deal.hours ? toTime(deal.hours[1]) : "",
    modes: deal.modes ?? [], min: deal.minSubtotalMinor ? String(deal.minSubtotalMinor / 100) : "", minAfter: Boolean(deal.minAfterOffers),
    productIds: deal.productIds ?? [], buy: String(deal.buy ?? 1), get: String(deal.get ?? 1),
    other: Boolean(deal.freeIds || deal.freeAllItems || deal.freeCategoryIds), freeIds: deal.freeIds ?? [], free: deal.kind !== "buy_get" || !deal.pct,
    scope: deal.allItems ? "all" : deal.categoryIds ? "categories" : "items", categoryIds: deal.categoryIds ?? [],
    freeScope: deal.freeAllItems ? "all" : deal.freeCategoryIds ? "categories" : "items", freeCategoryIds: deal.freeCategoryIds ?? [],
    pct: deal.kind === "buy_get" && deal.pct ? String(deal.pct) : "",
    offBy: deal.kind === "order_off" && deal.amountMinor ? "amount" : "pct",
    off: deal.kind === "order_off" ? (deal.amountMinor ? String(deal.amountMinor / 100) : String(deal.pct ?? "")) : "",
  };
}

/** The largest minimum or amount off the Worker takes (domain/order-deals.ts). */
const MAX_MINOR = 100_000_000;
export type DealNumber = "min" | "buy" | "get" | "pct" | "off";

/** The number boxes of the draft that do not hold a usable number, each with its reason. Only the boxes on screen count. */
export function dealNumberProblems(draft: DealDraft, locale: Locale): Partial<Record<DealNumber, string>> {
  const say = (en: string, ar: string) => pick(locale, en, ar);
  const problems: Partial<Record<DealNumber, string>> = {};
  const whole = (text: string, from: number, to: number) => { const value = readWhole(text); return typeof value === "number" && value >= from && value <= to; };
  const amount = (text: string) => { const value = readHundredths(text); return typeof value === "number" && value > 0 && value <= MAX_MINOR; };
  if (draft.min.trim() && !amount(draft.min)) problems.min = say("Enter a minimum order above 0, or leave it empty.", "أدخل حدًا أدنى أكبر من 0، أو اتركه فارغًا.");
  if (draft.kind === "buy_get") {
    const buys = readWhole(draft.buy) !== 0;
    if (!whole(draft.buy, 0, 9)) problems.buy = say("Buy must be 0 to 9.", "الشراء يجب أن يكون من 0 إلى 9.");
    if (!whole(draft.get, buys ? 1 : 0, 9)) problems.get = say(buys ? "Get must be 1 to 9." : "Get must be 0 to 9 (0 means every one).", buys ? "المجاني يجب أن يكون من 1 إلى 9." : "العدد يجب أن يكون من 0 إلى 9 (0 يعني الكل).");
    if (!draft.free && !whole(draft.pct, 1, 99)) problems.pct = say("Enter a percent from 1 to 99, or choose Free.", "أدخل نسبة من 1 إلى 99، أو اختر مجانًا.");
  }
  if (draft.kind === "order_off") {
    if (draft.offBy === "pct" ? !whole(draft.off, 1, 90) : !amount(draft.off)) problems.off = draft.offBy === "pct"
      ? say("Enter a percent from 1 to 90.", "أدخل نسبة من 1 إلى 90.") : say("Enter an amount above 0.", "أدخل مبلغًا أكبر من 0.");
  }
  return problems;
}

/** The stored offer, or the reason it is not complete yet. */
export function dealOf(draft: DealDraft, locale: Locale): OrderDeal | string {
  const say = (en: string, ar: string) => pick(locale, en, ar);
  const problem = Object.values(dealNumberProblems(draft, locale))[0];
  if (problem) return problem;
  const min = draft.min.trim() ? readHundredths(draft.min)! : undefined;
  if (draft.from && draft.to && draft.from > draft.to) return say("The last day must come after the first day.", "يجب أن يأتي آخر يوم بعد أول يوم.");
  const start = fromTime(draft.hourFrom), end = fromTime(draft.hourTo);
  if ((draft.hourFrom || draft.hourTo) && (start === null || end === null || start === end)) return say("Enter both times, and make them different, or leave both empty.", "أدخل الوقتين مختلفين، أو اتركهما فارغين.");
  if (draft.kind === "free_delivery" && draft.modes.length && !draft.modes.includes("delivery")) return say("Free delivery needs the Delivery order type.", "التوصيل المجاني يحتاج نوع الطلب توصيل.");
  const name = draft.name.trim();
  const deal: OrderDeal = {
    id: draft.id, kind: draft.kind, on: draft.on, ...(name ? { name: name.slice(0, 40) } : {}),
    ...(draft.from ? { from: draft.from } : {}), ...(draft.to ? { to: draft.to } : {}),
    ...(draft.days.length && draft.days.length < 7 ? { days: draft.days.map(Number) } : {}),
    ...(start !== null && end !== null ? { hours: [start, end] as [number, number] } : {}),
    ...(draft.modes.length && draft.modes.length < 3 ? { modes: draft.modes } : {}),
    ...(min !== undefined ? { minSubtotalMinor: min } : {}),
  };
  if (draft.kind === "buy_get") {
    const buy = readWhole(draft.buy)!, get = readWhole(draft.get)!;
    const bought = boughtSide(draft), given = givenSide(draft);
    if (!sideChosen(bought)) return say("Pick at least one item.", "اختر منتجًا واحدًا على الأقل.");
    const other = draft.other && buy > 0;
    if (other && !sideChosen(given)) return say("Pick the items they get.", "اختر المنتجات التي يحصلون عليها.");
    const same = (a: string[], b: string[]) => a.some((id) => b.includes(id));
    if (other && bought.scope === given.scope && (bought.scope === "all" || same(bought.scope === "items" ? bought.ids : bought.categoryIds,
      given.scope === "items" ? given.ids : given.categoryIds))) return say("An item can't be both bought and given.", "لا يمكن أن يكون المنتج للشراء وللهدية معًا.");
    if ([bought, ...(other ? [given] : [])].some((side) => side.scope !== "all" && (side.scope === "items" ? side.ids : side.categoryIds).length > MAX_DEAL_PRODUCTS))
      return say(`Pick up to ${MAX_DEAL_PRODUCTS} items, or whole categories.`, `اختر حتى ${MAX_DEAL_PRODUCTS} منتجًا، أو فئات كاملة.`);
    const pct = draft.free ? undefined : readWhole(draft.pct)!;
    Object.assign(deal, bought.scope === "all" ? { allItems: true } : bought.scope === "categories" ? { categoryIds: bought.categoryIds } : { productIds: bought.ids },
      !other ? {} : given.scope === "all" ? { freeAllItems: true } : given.scope === "categories" ? { freeCategoryIds: given.categoryIds } : { freeIds: given.ids },
      { buy, get, ...(pct ? { pct } : {}), ...(min !== undefined && draft.minAfter ? { minAfterOffers: true } : {}) });
  }
  if (draft.kind === "order_off") {
    if (draft.offBy === "pct") deal.pct = readWhole(draft.off)!;
    else deal.amountMinor = readHundredths(draft.off)!;
  }
  return deal;
}

const DAY_NAMES: Record<string, [string, string]> = { 0: ["Sun", "الأحد"], 1: ["Mon", "الاثنين"], 2: ["Tue", "الثلاثاء"], 3: ["Wed", "الأربعاء"], 4: ["Thu", "الخميس"], 5: ["Fri", "الجمعة"], 6: ["Sat", "السبت"] };
const MODE_NAMES: Record<OrderDealMode, [string, string]> = { dine_in: ["on-site", "داخل المكان"], delivery: ["delivery", "توصيل"], pickup: ["pickup", "استلام"] };

/** One plain sentence on what the offer gives and when, e.g. "Buy 2 of Latte or Mocha, get 1 more free · orders of 150 EGP or more · Fri, Sat". The minimum counts
 * its own amount ("150 EGP or more"): the cart applies it at exactly 150 (job 7 "over 200").. */
export function dealSentence(draft: DealDraft, locale: Locale, itemName: (id: string) => string, unit: string, categoryName: (id: string) => string = () => ""): string {
  const say = (en: string, ar: string) => pick(locale, en, ar);
  const list = (side: ItemSide) => {
    if (side.scope === "all") return say("any item", "أي منتج");
    const ids = side.scope === "categories" ? side.categoryIds : side.ids;
    const names = ids.slice(0, 2).map(side.scope === "categories" ? categoryName : itemName).filter(Boolean);
    const more = ids.length - names.length;
    return names.join(say(" or ", " أو ")) + (more > 0 && names.length ? say(` (+${more} more)`, ` (+${more} أخرى)`) : "") || say("the items you pick", "المنتجات التي تختارها");
  };
  let reward: string;
  if (draft.kind === "free_delivery") reward = say("Free delivery", "توصيل مجاني");
  else if (draft.kind === "order_off") {
    reward = draft.offBy === "pct" ? say(`${draft.off || "…"}% off the order`, `خصم ${draft.off || "…"}% على الطلب`) : say(`${draft.off || "…"} ${unit} off the order`, `خصم ${draft.off || "…"} ${unit} على الطلب`);
  } else {
    const deal = draft.free ? say("free", "مجانًا") : say(`at ${draft.pct || "…"}% off`, `بخصم ${draft.pct || "…"}%`);
    const buy = readWhole(draft.buy) || 0;
    if (!buy) {
      reward = readWhole(draft.get) ? say(`${draft.get} × ${list(boughtSide(draft))} ${deal}`, `${draft.get} × ${list(boughtSide(draft))} ${deal}`)
        : say(`${list(boughtSide(draft))} ${deal}`, `${list(boughtSide(draft))} ${deal}`);
    } else if (draft.other) {
      reward = say(`Buy ${buy} of ${list(boughtSide(draft))}, get ${draft.get} of ${list(givenSide(draft))} ${deal}`, `اشترِ ${buy} من ${list(boughtSide(draft))} واحصل على ${draft.get} من ${list(givenSide(draft))} ${deal}`);
    } else {
      reward = say(`Buy ${buy} of ${list(boughtSide(draft))}, get ${draft.get} more ${deal}`, `اشترِ ${buy} من ${list(boughtSide(draft))} واحصل على ${draft.get} إضافي ${deal}`);
    }
  }
  const sep = say(", ", "، ");
  const conditions = [
    draft.min ? say(`orders of ${draft.min} ${unit} or more`, `للطلبات من ${draft.min} ${unit} فأكثر`)
      + (draft.kind === "buy_get" && draft.minAfter ? say(" after other discounts", " بعد الخصومات الأخرى") : "") : "",
    draft.modes.length && draft.modes.length < 3 ? draft.modes.map((mode) => pick(locale, ...MODE_NAMES[mode])).join(sep) + say(" only", " فقط") : "",
    draft.days.length && draft.days.length < 7 ? ["6", "0", "1", "2", "3", "4", "5"].filter((day) => draft.days.includes(day)).map((day) => pick(locale, ...DAY_NAMES[day]!)).join(sep) : "",
    draft.hourFrom && draft.hourTo ? say(`${wallTime(draft.hourFrom, locale)} to ${wallTime(draft.hourTo, locale)}`, `من ${wallTime(draft.hourFrom, locale)} إلى ${wallTime(draft.hourTo, locale)}`) : "",
    draft.from || draft.to ? `${draft.from || "…"} → ${draft.to || "…"}` : "",
  ].filter(Boolean);
  return [reward, ...conditions].join(" · ");
}

/** Item offers (buy_get, on) that share items with an item offer the cart applies before them, for a warning on the later
 * offer's card (job 7: overlapping item offers dropped silently). The cart goes through the item offers in list order,
 * those counting their minimum after other discounts last (domain/order-deals.ts minAfterOffersLast), and each takes the
 * units it uses, so the later one only gets what is left when both are on together. Keyed by the later offer's id: the
 * first offer it shares items with, and the shared item ids. */
export function sharedItemOffers(drafts: readonly DealDraft[], menu: readonly MenuProduct[] = []): Map<string, { first: DealDraft; itemIds: string[] }> {
  const items = (draft: DealDraft) => new Set([...sideMembers(boughtSide(draft), menu), ...(draft.other && readWhole(draft.buy) !== 0 ? sideMembers(givenSide(draft), menu) : [])]);
  const after = (draft: DealDraft) => Boolean(draft.min && draft.minAfter);
  const live = drafts.filter((draft) => draft.on && draft.kind === "buy_get");
  const order = [...live.filter((draft) => !after(draft)), ...live.filter(after)];
  const shared = new Map<string, { first: DealDraft; itemIds: string[] }>();
  order.forEach((draft, index) => {
    const mine = items(draft);
    for (const first of order.slice(0, index)) {
      const itemIds = [...items(first)].filter((id) => mine.has(id));
      if (itemIds.length) { shared.set(draft.id, { first, itemIds }); return; }
    }
  });
  return shared;
}

/** The offers that are saved: every finished one. An unfinished offer is left out (its card says why) and the rest still
 * save; it used to hold back every change after it, so Done dropped the offers added later (job 7). Null when the finished
 * ones still fail the Worker's own check. */
export function savableDeals(results: ReadonlyArray<OrderDeal | string>): OrderDeal[] | null {
  const complete = results.filter((deal): deal is OrderDeal => typeof deal !== "string");
  try { validateOrderDeals(complete); } catch { return null; }
  return complete;
}

// Owns the plain rules behind the "Offers at checkout" screens: which card an offer opens in, the name guests see when the
// owner types none, the line under each offer, the example bill (worked out with the order's own money math), and when two
// money-off offers can meet on one order. Excludes the draft and its saved shape (../editors/order-deal-builder.ts), the
// Worker's validation and "on now" rule (domain/order-deals.ts) and everything drawn.
import { orderAmounts } from "@/workers/phase1-foundation/src/domain/order-pricing";
import { dealIsLive, inHours, resolveDealItems, type OrderDeal, type OrderDealMode } from "@/workers/phase1-foundation/src/domain/order-deals";
import { siteCopy } from "@/workers/phase1-foundation/src/profile-ui/site/site-copy";
import { wallTime, zoneWords } from "@/apps/shared/clock";
import { readHundredths, readWhole } from "@/apps/owner/number-text";
import { pick, type Locale } from "../copy";
import { boughtSide, dealOf, givenSide, sideChosen, sideMembers, type DealDraft, type ItemSide } from "../editors/order-deal-builder";

export type MenuItem = { id: string; name: { en: string; ar: string }; priceMinor: number | null; categoryIds?: string[] | undefined; image?: string | undefined };
export type MenuCategory = { id: string; name: { en: string; ar: string }; image?: string | undefined };
export type Menu = { products: MenuItem[]; categories: MenuCategory[] };
export const EMPTY_MENU: Menu = { products: [], categories: [] };

export const nameOf = (entry: { name: { en: string; ar: string } } | undefined, locale: Locale) => entry ? entry.name[locale] || entry.name.en || entry.name.ar : "";
export const itemName = (menu: Menu, id: string, locale: Locale) => nameOf(menu.products.find((item) => item.id === id), locale) || pick(locale, "Removed item", "منتج محذوف");
export const categoryName = (menu: Menu, id: string, locale: Locale) => nameOf(menu.categories.find((category) => category.id === id), locale) || pick(locale, "Removed category", "فئة محذوفة");

/** "1,250 EGP", "12.50 ج.م": whole amounts without decimals. */
export const money = (minor: number, unit: string) => `${(minor / 100).toLocaleString("en-US", { minimumFractionDigits: minor % 100 ? 2 : 0, maximumFractionDigits: 2 })} ${unit}`;

/** The card an offer is edited in. Fixed when the card opens, so typing never moves the boxes. */
export type CardShape = "money" | "delivery" | "buy_same" | "buy_other" | "items_off" | "gift" | "items";
export function shapeOf(draft: DealDraft): CardShape {
  if (draft.kind === "order_off") return "money";
  if (draft.kind === "free_delivery") return "delivery";
  if (readWhole(draft.buy) !== 0) return draft.other ? "buy_other" : "buy_same";
  if (readWhole(draft.get) === 0 && !draft.free) return "items_off";
  return draft.free && readWhole(draft.get) !== 0 ? "gift" : "items";
}

/** True for "buy one, get one more of the same at half price". */
const secondHalf = (draft: DealDraft) => !draft.other && !draft.free && readWhole(draft.buy) === 1 && readWhole(draft.get) === 1 && readWhole(draft.pct) === 50;

/** The items of a side in words: "All Coffee (4 items)", "Coffee and Bakery (9 items)", "Cookie", "3 items", "Whole menu". */
export function sideWords(side: ItemSide, menu: Menu, locale: Locale): string {
  const say = (en: string, ar: string) => pick(locale, en, ar);
  if (!sideChosen(side)) return say("Choose", "اختر");
  const count = sideMembers(side, menu.products).length;
  if (side.scope === "all") return say(`Whole menu (${count} items)`, `القائمة كلها (${count})`);
  if (side.scope === "items") {
    if (side.ids.length === 1) return itemName(menu, side.ids[0]!, locale);
    if (side.ids.length === 2) return side.ids.map((id) => itemName(menu, id, locale)).join(say(", ", "، "));
    return say(`${side.ids.length} items`, `${side.ids.length} منتجات`);
  }
  const names = side.categoryIds.map((id) => categoryName(menu, id, locale));
  if (names.length === 1) return say(`All ${names[0]} (${count} items)`, `كل ${names[0]} (${count})`);
  const listed = names.length === 2 ? names.join(say(" and ", " و")) : say(`${names.length} categories`, `${names.length} فئات`);
  return say(`${listed} (${count} items)`, `${listed} (${count})`);
}

const clip = (text: string) => Array.from(text).slice(0, 40).join("").trim();

/** The name saved when the owner types none, in the page's language, as guests read it. */
export function autoName(draft: DealDraft, language: Locale, menu: Menu, unit: string): string {
  const say = (en: string, ar: string) => pick(language, en, ar);
  if (draft.kind === "free_delivery") return say("Free delivery", "توصيل مجاني");
  if (draft.kind === "order_off") {
    const amount = readHundredths(draft.off);
    // "…" while the box is still empty; such an offer cannot be saved.
    const off = draft.offBy === "pct" || !amount ? say(`${draft.off || "…"}${draft.offBy === "pct" ? "%" : ` ${unit}`} off`, `خصم ${draft.off || "…"}${draft.offBy === "pct" ? "%" : ` ${unit}`}`)
      : say(`${money(amount, unit)} off`, `خصم ${money(amount, unit)}`);
    return clip(draft.modes.length === 1 && draft.modes[0] === "pickup" ? `${off} ${say("pick-up", "للاستلام")}` : off);
  }
  const buy = readWhole(draft.buy) || 0, get = readWhole(draft.get) || 0;
  if (buy) {
    if (draft.free) return say(`Buy ${buy}, get ${get} free`, `اشترِ ${buy} واحصل على ${get} مجانًا`);
    if (secondHalf(draft)) return say("Second one at half price", "الثاني بنصف السعر");
    return say(`Buy ${buy}, get ${get} at ${draft.pct}% off`, `اشترِ ${buy} واحصل على ${get} بخصم ${draft.pct}%`);
  }
  if (!draft.free) return say(`${draft.pct}% off`, `خصم ${draft.pct}%`);
  const members = draft.scope === "items" ? draft.productIds : [];
  return clip(members.length === 1 ? say(`Free ${itemName(menu, members[0]!, language)}`, `${itemName(menu, members[0]!, language)} مجانًا`) : say("Free gift", "هدية مجانية"));
}

/** Saturday first, as the week reads in Egypt; values are Date.getDay() numbers. */
export const WEEK: ReadonlyArray<{ day: string; short: [string, string]; full: [string, string] }> = [
  { day: "6", short: ["Sat", "السبت"], full: ["Saturday", "السبت"] }, { day: "0", short: ["Sun", "الأحد"], full: ["Sunday", "الأحد"] },
  { day: "1", short: ["Mon", "الاثنين"], full: ["Monday", "الاثنين"] }, { day: "2", short: ["Tue", "الثلاثاء"], full: ["Tuesday", "الثلاثاء"] },
  { day: "3", short: ["Wed", "الأربعاء"], full: ["Wednesday", "الأربعاء"] }, { day: "4", short: ["Thu", "الخميس"], full: ["Thursday", "الخميس"] },
  { day: "5", short: ["Fri", "الجمعة"], full: ["Friday", "الجمعة"] },
];

/** "Saturday to Thursday" for days in a row (the week may wrap), else the days one by one. */
export function dayWords(days: readonly string[], locale: Locale, long = false): string {
  const chosen = WEEK.map((entry) => days.includes(entry.day));
  const count = chosen.filter(Boolean).length;
  const name = (index: number) => pick(locale, ...WEEK[index]![long ? "full" : "short"]);
  if (!count || count === 7) return "";
  const starts = chosen.flatMap((on, index) => (on && !chosen[(index + 6) % 7] ? [index] : []));
  if (starts.length === 1 && count > 2) return `${name(starts[0]!)} ${pick(locale, "to", "إلى")} ${name((starts[0]! + count - 1) % 7)}`;
  return WEEK.flatMap((_, index) => (chosen[index] ? [name(index)] : [])).join(pick(locale, ", ", "، "));
}

export const hourWords = (from: string, to: string, locale: Locale) => from && to ? `${wallTime(from, locale)} ${pick(locale, "to", "إلى")} ${wallTime(to, locale)}` : "";

/** "10 Dec", "١٠ ديسمبر" read as a plain calendar day. */
export const dateWords = (day: string, locale: Locale) => new Intl.DateTimeFormat(locale === "ar" ? "ar-EG-u-nu-latn" : "en-GB", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${day}T00:00:00Z`));

/** The closed line "When": all the time, or the days, hours and dates chosen. */
export function whenWords(draft: DealDraft, locale: Locale): string {
  const say = (en: string, ar: string) => pick(locale, en, ar);
  return [dayWords(draft.days, locale), hourWords(draft.hourFrom, draft.hourTo, locale),
    draft.from ? say(`from ${dateWords(draft.from, locale)}`, `من ${dateWords(draft.from, locale)}`) : "",
    draft.to ? say(`to ${dateWords(draft.to, locale)}`, `حتى ${dateWords(draft.to, locale)}`) : ""].filter(Boolean).join(say(", ", "، ")) || say("All the time", "طوال الوقت");
}

/** The sentence under the When choices, on the café's clock. */
export function whenSentence(draft: DealDraft, locale: Locale, timeZone: string): string {
  const say = (en: string, ar: string) => pick(locale, en, ar);
  const days = dayWords(draft.days, locale, true) || say("Every day", "كل يوم");
  const hours = draft.hourFrom && draft.hourTo
    ? say(`from ${hourWords(draft.hourFrom, draft.hourTo, locale)}`, `من ${hourWords(draft.hourFrom, draft.hourTo, locale)}`)
    : say("all day", "طوال اليوم");
  return `${days}${say(", ", "، ")}${hours}${say(", ", "، ")}${zoneWords(timeZone, locale)}.`;
}

const MODE_WORDS: Record<OrderDealMode, [string, string]> = { dine_in: ["At a table", "على الطاولة"], delivery: ["Delivery", "توصيل"], pickup: ["Pick-up", "استلام"] };
export const modeName = (mode: OrderDealMode, locale: Locale) => pick(locale, ...MODE_WORDS[mode]);
export const modeWords = (modes: readonly OrderDealMode[], locale: Locale) => modes.length && modes.length < 3
  ? modes.map((mode) => modeName(mode, locale)).join(pick(locale, ", ", "، ")) : pick(locale, "All", "الكل");

/** Today's date on the café's clock, YYYY-MM-DD. */
export function cafeDay(now: Date, timeZone: string): string {
  const format = (zone: string) => new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
  try { return format(timeZone); } catch { return format("Africa/Cairo"); }
}

/** The line under an offer's name in the list. */
export function stateLine(deal: OrderDeal, now: Date, timeZone: string, draft: DealDraft, menu: Menu, locale: Locale, unit: string): string {
  const say = (en: string, ar: string) => pick(locale, en, ar);
  if (!deal.on) return say("Off", "متوقف");
  if (deal.to && deal.to < cafeDay(now, timeZone)) return say(`Ended on ${dateWords(deal.to, locale)}`, `انتهى يوم ${dateWords(deal.to, locale)}`);
  if (deal.kind === "buy_get" && !resolveDealItems([deal], menu.products).length && menu.products.length) return say("No items left to give it on", "لا توجد منتجات يعمل عليها");
  const minimum = draft.min ? say(`orders of ${money(deal.minSubtotalMinor ?? 0, unit)} or more`, `للطلبات من ${money(deal.minSubtotalMinor ?? 0, unit)} فأكثر`) : "";
  const only = draft.modes.length && draft.modes.length < 3 && deal.kind !== "free_delivery" ? say(`${modeWords(draft.modes, locale)} only`, `${modeWords(draft.modes, locale)} فقط`) : "";
  if (dealIsLive(deal, now, timeZone)) return [say("On now", "يعمل الآن"), minimum, only].filter(Boolean).join(" · ");
  const when = whenWords(draft, locale);
  return [say("Not on now", "لا يعمل الآن"), when, minimum].filter(Boolean).join(" · ");
}

/** The other language's name of an offer stays only while its own name does, so a renamed offer leaves none behind. */
export const keptNames = (before: OrderDeal | undefined, name: string): Pick<OrderDeal, "i18n"> =>
  before?.i18n && before.name === name ? { i18n: before.i18n } : {};

/** True when one order can fit both: their order types, days, hours and dates all overlap. */
export function canMeet(a: OrderDeal, b: OrderDeal): boolean {
  if (!a.on || !b.on || a.kind !== "order_off" || b.kind !== "order_off") return false;
  const overlap = <T,>(x: readonly T[] | undefined, y: readonly T[] | undefined) => !x || !y || x.some((value) => y.includes(value));
  if (!overlap(a.modes, b.modes) || !overlap(a.days, b.days)) return false;
  if ((a.from && b.to && a.from > b.to) || (b.from && a.to && b.from > a.to)) return false;
  // Two windows meet when either one's first minute is inside the other.
  return !a.hours || !b.hours || inHours(a.hours, b.hours[0]) || inHours(b.hours, a.hours[0]);
}

type Line = { productId: string; priceMinor: number; qty: number };
const total = (lines: Line[], deals: OrderDeal[], best: boolean) => orderAmounts(lines, { charges: null, deals, best }, "dine_in", () => true);
/** A deal as the example reads it: on, and counted whatever the day or the order type. */
function anyTime(deal: OrderDeal): OrderDeal {
  const plain: OrderDeal = { ...deal, on: true };
  for (const key of ["from", "to", "days", "hours", "modes"] as const) delete plain[key];
  return plain;
}

export type Bill = { caption: string; rows: Array<[string, string]>; /** What the order pays on top, before the offer. */ added: Array<[string, string]>; off: [string, string]; total: [string, string] };

/** A round order, in minor units, that reaches the minimum: an example amount. */
const orderAbove = (min: number, usual: number) => Math.max(usual, min ? min + 5000 : 0);

/** The guest's bill for one example order of this offer, from the items on the menu; null until there is something to show. */
export function exampleBill(draft: DealDraft, menu: Menu, locale: Locale, unit: string, deliveryFeeMinor: number): Bill | null {
  const say = (en: string, ar: string) => pick(locale, en, ar);
  // An example is shown while the items are still being picked: any priced item stands in.
  const priced = menu.products.filter((item) => (item.priceMinor ?? 0) > 0);
  const chosen = (side: ItemSide, not?: string): MenuItem | undefined => {
    const members = new Set(sideMembers(side, menu.products));
    return priced.find((item) => members.has(item.id) && item.id !== not) ?? priced.find((item) => item.id !== not);
  };
  const stand: DealDraft = draft.kind !== "buy_get" ? draft : { ...draft, scope: "items", productIds: ["a"], freeScope: "items", freeIds: draft.other ? ["b"] : [] };
  const made = dealOf({ ...stand, name: "", from: "", to: "", days: [], hourFrom: "", hourTo: "", modes: [] }, locale);
  if (typeof made === "string") return null;
  const deal = anyTime(made);
  const totalLabel = say("Total before tax", "الإجمالي قبل الضريبة");
  const orderCaption = (amount: number) => say(`Example: an order of ${amount / 100}`, `مثال: طلب بمبلغ ${amount / 100}`);
  const food = say("Food", "المنتجات");

  if (deal.kind === "order_off") {
    let amount = orderAbove(deal.minSubtotalMinor ?? 0, 35000);
    if ((deal.amountMinor ?? 0) >= amount) amount = deal.amountMinor! * 2;
    const result = total([{ productId: "food", priceMinor: amount, qty: 1 }], [deal], false);
    const label = deal.pct ? say(`${deal.pct}% off`, `خصم ${deal.pct}%`) : say(`${money(deal.amountMinor!, unit)} off`, `خصم ${money(deal.amountMinor!, unit)}`);
    return { caption: orderCaption(amount), rows: [[food, money(amount, unit)]], added: [], off: [label, `−${money(result.discountMinor, unit)}`], total: [totalLabel, money(result.totalMinor, unit)] };
  }
  if (deal.kind === "free_delivery") {
    const amount = orderAbove(deal.minSubtotalMinor ?? 0, 25000);
    return { caption: say(`Example: a delivery order of ${amount / 100}`, `مثال: طلب توصيل بمبلغ ${amount / 100}`),
      rows: [[food, money(amount, unit)]], added: [[siteCopy(locale)("Delivery Fees"), money(deliveryFeeMinor, unit)]],
      off: [say("Free delivery", "توصيل مجاني"), `−${money(deliveryFeeMinor, unit)}`], total: [totalLabel, money(amount, unit)] };
  }

  const first = chosen(boughtSide(draft));
  if (!first) return null;
  const second = draft.other ? chosen(givenSide(draft), first.id) : undefined;
  if (draft.other && !second) return null;
  const buy = deal.buy ?? 0, get = deal.get ?? 0;
  const label = (item: MenuItem, units: number) => `${units > 1 ? `${units} × ` : ""}${nameOf(item, locale)}`;
  const line = (item: MenuItem, qty: number): Line => ({ productId: item.id, priceMinor: item.priceMinor!, qty });
  const gift = !buy && deal.minSubtotalMinor !== undefined;
  const lines: Line[] = buy ? (second ? [line(first, buy), line(second, get)] : [line(first, buy + get)]) : [line(first, get || 1)];
  if (gift) lines.unshift({ productId: "food", priceMinor: Math.max(deal.minSubtotalMinor! - first.priceMinor!, 10000), qty: 1 });
  const applied = total(lines, resolveDealItems([{ ...deal, productIds: [first.id], ...(second ? { freeIds: [second.id] } : {}) }], menu.products), false);
  const given = second ?? first, units = get || 1;
  const offLabel = deal.pct ? say(`${deal.pct}% off`, `خصم ${deal.pct}%`) : say(`${label(given, units)} free`, `${label(given, units)} مجانًا`);
  const rows: Array<[string, string]> = lines.map((one) => {
    const item = one.productId === "food" ? undefined : menu.products.find((entry) => entry.id === one.productId)!;
    return [item ? label(item, one.qty) : food, money(one.priceMinor * one.qty, unit)];
  });
  const caption = gift ? say(`Example: ${lines[0]!.priceMinor / 100} of food and ${nameOf(first, locale)}`, `مثال: منتجات بمبلغ ${lines[0]!.priceMinor / 100} و${nameOf(first, locale)}`)
    : say(`Example: ${lines.map((one) => `${one.qty} × ${itemName(menu, one.productId, locale)}`).join(" and ")}`,
      `مثال: ${lines.map((one) => `${one.qty} × ${itemName(menu, one.productId, locale)}`).join(" و")}`);
  return { caption, rows, added: [], off: [offLabel, `−${money(applied.discountMinor, unit)}`], total: [totalLabel, money(applied.totalMinor, unit)] };
}

/** Two money-off offers on one order, both ways: what the guest pays and how it is worked out. */
export function stackingExample(first: OrderDeal, second: OrderDeal, unit: string): { amount: number; both: string; bigger: string } {
  const deals = [anyTime(first), anyTime(second)];
  const amount = Math.max(40000, first.minSubtotalMinor ?? 0, second.minSubtotalMinor ?? 0);
  const lines = [{ productId: "food", priceMinor: amount, qty: 1 }];
  const text = (result: ReturnType<typeof total>) => `${[amount, ...result.applied.map((entry) => entry.minor)].map((minor) => minor / 100).join(" − ")} = ${money(result.totalMinor, unit)}`;
  return { amount, both: text(total(lines, deals, false)), bigger: text(total(lines, deals, true)) };
}

/** What the Ordering screen's "Offers at checkout" line shows. */
export function checkoutOffersValue(model: { orderDeals?: ReadonlyArray<{ on: boolean }> | undefined }, locale: Locale): string {
  const deals = model.orderDeals ?? [];
  const on = deals.filter((deal) => deal.on).length;
  return !deals.length ? pick(locale, "None", "لا يوجد") : !on ? pick(locale, "All off", "كلها متوقفة") : pick(locale, `${on} on`, `${on} يعمل`);
}

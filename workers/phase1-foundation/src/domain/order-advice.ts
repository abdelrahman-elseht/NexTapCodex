// Owns what the Sales page's "What to do" reads from the full orders (docs/specs/ui-refactor/SALES_SCREEN.md "What to do"):
// the orders never confirmed, the regular customers who stopped, the item most often ordered alone with what is added to it,
// the hours that wait long and are cancelled, the people who ordered once, and the checkout offers now on. One read when the
// page is opened; nothing is written. The rest comes from the daily totals the app already has.
// Excludes who may ask (routes/owner-order-history.ts) and the sentences and order of the suggestions (the owner app).
import type { D1Database } from "@cloudflare/workers-types";
import { dayIn, hourIn } from "./order-book";
import type { OrderDeal } from "./order-deals";
import type { Money } from "./order-day-summary";
import { oldestKeptDay, pricesOf, shiftDay, type RecordLine, type SavedOrder } from "./order-records";
import { keptOrders, REGULAR_ORDERS } from "./order-sales";

/** Orders never confirmed and ordered alone are counted over this many days. */
export const ADVICE_DAYS = 30;
/** A regular has stopped after this many days of silence at least, and three times their usual gap. */
export const STOPPED_DAYS = 14;
/** One order and then this many days of silence. */
export const ONCE_DAYS = 14;
const WAITING_SHOWN = 50, STOPPED_SHOWN = 100, ALONE_ORDERS = 10, ADDED_ORDERS = 3, PEAK_ORDERS = 3;
/** A slow two hours: this many confirmed orders and guest cancels, a usual wait of 5 minutes or more, and half again the rest of the day's. */
const SLOW_ORDERS = 5, SLOW_CANCELS = 3, SLOW_SECONDS = 300, SLOWER = 1.5;

/** `items`: the name the guest saw, how many, and the menu item's id when the order kept it. */
export type WaitingOrder = { id: string; at: number; day: string; hour: number; table: string; mode?: "delivery" | "pickup"; items: Array<[name: string, quantity: number, id?: string]>;
  total?: number; currency?: string };
/** `monthly`: what they paid in 30 days of the time they were ordering, never more than they paid. */
export type StoppedRegular = { name: string; phone: string; orders: number; lastDay: string; monthly: Money };
export type AloneItem = { id?: string; name: string };
export type Together = { item: AloneItem; orders: number; partner: AloneItem & { minor: number; currency: string } };
/** Confirmed orders of these two hours usually waited `minutes`; `cancelled` guest cancels of them were worth `money`. */
export type SlowHours = { hour: number; minutes: number; cancelled: number; money: Money };
export type OnceGuest = { name: string; phone: string; lastDay: string };
export type AdviceAnswer = {
  today: string;
  /** Confirmed orders kept, up to 45 days: the "ordered together" suggestion starts at 100. */
  confirmed: number;
  waiting: { orders: number; money: Money; peak: { hour: number; orders: number } | null; list: WaitingOrder[] };
  stopped: StoppedRegular[];
  together: Together | null;
  slow: SlowHours | null;
  /** `people` in all; `list` holds those who paid most. */
  once: { people: number; money: Money; list: OnceGuest[] };
  /** The published checkout offers that are on and running today. */
  offers: OrderDeal[];
  /** The plan does not name past guests: `stopped` and `once` are empty, and this is the tier that has them. */
  locked?: { guests: { requiredTier: number } };
  failed?: string[];
};

const DAY_MS = 86_400_000;
const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);
const addMoney = (into: Money, currency: string, minor: number) => { into[currency] = (into[currency] ?? 0) + minor; };
/** The lines of an order that were sold. */
const sold = (order: SavedOrder): RecordLine[] => order.sale?.items.filter((line) => !line.x || line.x === "unchecked") ?? [];
const keyOf = (line: RecordLine) => line.k ?? line.n;
const itemOf = (line: RecordLine): AloneItem => ({ ...(line.k ? { id: line.k } : {}), name: line.n });

function waitingOf(orders: ReadonlyArray<SavedOrder & { day: string }>, zone: string): AdviceAnswer["waiting"] {
  const money: Money = {}, slots = new Array<number>(12).fill(0);
  const list = orders.filter((order) => order.state === "waiting").sort((a, b) => b.at - a.at).map((order): WaitingOrder => {
    const hour = hourIn(order.at, zone), prices = pricesOf(order.sale);
    slots[Math.floor(hour / 2)]! += 1;
    if (prices) addMoney(money, prices.currency, prices.total);
    return { id: order.id, at: order.at, day: order.day, hour, table: order.sale?.table ?? "", ...(order.sale?.mode ? { mode: order.sale.mode } : {}),
      items: sold(order).map((line): [string, number, string?] => line.k ? [line.n, line.q, line.k] : [line.n, line.q]), ...(prices ? { total: prices.total, currency: prices.currency } : {}) };
  });
  const most = Math.max(...slots);
  // a time is named only when it holds a good part of them
  const peak = most >= PEAK_ORDERS && most * 5 >= list.length * 2 ? { hour: slots.indexOf(most) * 2, orders: most } : null;
  return { orders: list.length, money, peak, list: list.slice(0, WAITING_SHOWN) };
}

function stoppedOf(orders: ReadonlyArray<SavedOrder & { day: string }>, today: string): StoppedRegular[] {
  const people = new Map<string, { name: string; at: number; orders: number; days: Set<string>; money: Money }>();
  for (const order of orders) {
    const phone = order.who?.phone;
    if (!phone || order.state !== "confirmed") continue;
    let person = people.get(phone);
    if (!person) people.set(phone, person = { name: "", at: 0, orders: 0, days: new Set(), money: {} });
    person.orders += 1;
    person.days.add(order.day);
    if (order.who?.name && order.at >= person.at) { person.name = order.who.name; person.at = order.at; }
    const prices = pricesOf(order.sale);
    if (prices) addMoney(person.money, prices.currency, prices.total);
  }
  const stopped: StoppedRegular[] = [];
  for (const [phone, person] of people) {
    const days = [...person.days].sort();
    // three orders on one day are one visit: no usual gap to compare the silence with
    if (person.orders < REGULAR_ORDERS || days.length < 2) continue;
    const first = days[0]!, last = days[days.length - 1]!, span = daysBetween(first, last);
    const gap = span / (days.length - 1);
    if (daysBetween(last, today) < Math.max(STOPPED_DAYS, gap * 3)) continue;
    const months = Math.max(1, (span + gap) / 30);
    stopped.push({ name: person.name, phone, orders: person.orders, lastDay: last,
      monthly: Object.fromEntries(Object.entries(person.money).map(([currency, minor]) => [currency, Math.floor(minor / months)])) });
  }
  const paid = (person: StoppedRegular) => Object.values(person.monthly).reduce((sum, minor) => sum + minor, 0);
  return stopped.sort((a, b) => paid(b) - paid(a) || b.orders - a.orders || a.phone.localeCompare(b.phone)).slice(0, STOPPED_SHOWN);
}

/** The item most often ordered with nothing else (a meal offer is not one), and the item most often added to it. */
function togetherOf(orders: ReadonlyArray<SavedOrder>): Together | null {
  const alone = new Map<string, number>(), items = new Map<string, AloneItem>(), baskets: string[][] = [];
  const price = new Map<string, { minor: number; quantity: number; currency: string }>();
  for (const order of orders) {
    if (order.state !== "confirmed") continue;
    const lines = sold(order);
    const keys = new Set<string>();
    for (const line of lines) {
      if (line.m) continue;
      const key = keyOf(line);
      keys.add(key);
      items.set(key, itemOf(line));   // newest name last
      const currency = order.sale?.prices?.currency;
      if (line.p === undefined || !currency) continue;
      const found = price.get(key) ?? { minor: 0, quantity: 0, currency };
      if (found.currency === currency) price.set(key, { minor: found.minor + line.p, quantity: found.quantity + line.q, currency });
    }
    if (!keys.size) continue;
    baskets.push([...keys]);
    if (keys.size === 1 && !lines.some((line) => line.m)) { const [only] = keys; alone.set(only!, (alone.get(only!) ?? 0) + 1); }
  }
  for (const [key, count] of [...alone].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))) {
    if (count < ALONE_ORDERS) break;
    const added = new Map<string, number>();
    for (const basket of baskets) if (basket.includes(key)) for (const other of basket) if (other !== key) added.set(other, (added.get(other) ?? 0) + 1);
    const partner = [...added].filter(([other, times]) => times >= ADDED_ORDERS && price.get(other)?.minor).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0];
    if (!partner) continue;
    const found = price.get(partner)!;
    return { item: items.get(key)!, orders: count, partner: { ...items.get(partner)!, minor: Math.round(found.minor / found.quantity), currency: found.currency } };
  }
  return null;
}

const middle = (values: number[]) => values.sort((a, b) => a - b)[Math.floor(values.length / 2)]!;

/** A guest's cancel keeps no time of its own, so only the wait of the confirmed orders is told beside the cancels. */
function slowOf(orders: ReadonlyArray<SavedOrder>, zone: string): SlowHours | null {
  const slots = Array.from({ length: 12 }, () => ({ waits: [] as number[], cancelled: 0, money: {} as Money }));
  for (const order of orders) {
    const slot = slots[Math.floor(hourIn(order.at, zone) / 2)]!;
    if (order.state === "confirmed" && order.doneAt !== undefined) slot.waits.push((order.doneAt - order.at) / 1000);
    if (order.state !== "cancelled") continue;
    slot.cancelled += 1;
    const prices = pricesOf(order.sale);
    if (prices) addMoney(slot.money, prices.currency, prices.total);
  }
  const worth = (money: Money) => Object.values(money).reduce((sum, minor) => sum + minor, 0);
  let found: SlowHours | null = null;
  slots.forEach((slot, index) => {
    if (slot.waits.length < SLOW_ORDERS || slot.cancelled < SLOW_CANCELS) return;
    const others = slots.flatMap((other) => other === slot ? [] : other.waits);
    const usual = middle([...slot.waits]);
    if (usual < SLOW_SECONDS || (others.length && usual < middle(others) * SLOWER)) return;
    if (found && worth(slot.money) <= worth(found.money)) return;
    found = { hour: index * 2, minutes: Math.round(usual / 60), cancelled: slot.cancelled, money: slot.money };
  });
  return found;
}

/** People with one confirmed order in the kept days and nothing from them since. */
function onceOf(orders: ReadonlyArray<SavedOrder & { day: string }>, today: string): AdviceAnswer["once"] {
  const people = new Map<string, { name: string; confirmed: number; lastDay: string; money: Money }>();
  for (const order of orders) {
    const phone = order.who?.phone;
    if (!phone) continue;
    let person = people.get(phone);
    if (!person) people.set(phone, person = { name: "", confirmed: 0, lastDay: order.day, money: {} });
    if (order.day > person.lastDay) person.lastDay = order.day;
    if (order.who?.name) person.name = order.who.name;
    if (order.state !== "confirmed") continue;
    person.confirmed += 1;
    const prices = pricesOf(order.sale);
    if (prices) addMoney(person.money, prices.currency, prices.total);
  }
  const once = [...people].filter(([, person]) => person.confirmed === 1 && daysBetween(person.lastDay, today) >= ONCE_DAYS);
  const money: Money = {};
  for (const [, person] of once) for (const [currency, minor] of Object.entries(person.money)) addMoney(money, currency, minor);
  const paid = (value: Money) => Object.values(value).reduce((sum, minor) => sum + minor, 0);
  return { people: once.length, money, list: once.sort((a, b) => paid(b[1].money) - paid(a[1].money) || a[0].localeCompare(b[0])).slice(0, STOPPED_SHOWN)
    .map(([phone, person]) => ({ name: person.name, phone, lastDay: person.lastDay })) };
}

export type KeptOrders = Awaited<ReturnType<typeof keptOrders>>;

/** `kept`: the full orders when the caller has already read them (from `oldestKeptDay` on, on the same zone). `guestsFromTier`: set when the plan has no guest lists. They are then neither worked out nor in the answer. */
export async function readAdvice(db: D1Database, book: { history(): Promise<SavedOrder[]> }, pageId: string, input: { timeZone: string; now?: number; deals?: readonly OrderDeal[]; guestsFromTier?: number | undefined; kept?: KeptOrders }): Promise<AdviceAnswer> {
  const now = input.now ?? Date.now(), zone = input.timeZone;
  const dayOf = (at: number) => dayIn(at, zone);
  const today = dayOf(now);
  const { days, broken } = input.kept ?? await keptOrders(db, book, pageId, oldestKeptDay(today), dayOf, today);
  const orders = [...days].sort(([a], [b]) => a.localeCompare(b)).flatMap(([day, list]) => [...list].sort((a, b) => a.at - b.at).map((order) => ({ ...order, day })));
  const from = shiftDay(today, -ADVICE_DAYS);
  // today is not over: an order waiting now is not missed yet
  const before = orders.filter((order) => order.day >= from && order.day < today);
  const failed = [...broken].sort();
  const guests = input.guestsFromTier === undefined;
  return { today, confirmed: orders.filter((order) => order.state === "confirmed").length, waiting: waitingOf(before, zone), stopped: guests ? stoppedOf(orders, today) : [],
    together: togetherOf(orders.filter((order) => order.day >= from)), slow: slowOf(before, zone), once: guests ? onceOf(orders, today) : { people: 0, money: {}, list: [] },
    offers: (input.deals ?? []).filter((deal) => deal.on && (!deal.from || deal.from <= today) && (!deal.to || deal.to >= today)),
    ...(input.guestsFromTier === undefined ? {} : { locked: { guests: { requiredTier: input.guestsFromTier } } }), ...(failed.length ? { failed } : {}) };
}

// Owns Order history's numbers in the app: what the Worker's history read answers (domain/order-history.ts), its orders in
// the shape the cards and the CSV already take, the time ranges, a range's money and counts, and which of this phone's own
// orders the read does not list; also the whole of a very big order for its page. Pure but for the two reads.
import { ownerGet, OwnerAccessError } from "../api";
import { cleanPagerOrder, type PagerOrder, type PagerOrderItem } from "../screens/pager-order";
import { cafeZone, keepCafeZone } from "./safety";
import type { KeptOrder, KeptState } from "./store";

export type ServerOrder = {
  id: string; at: number; day: string; state: "waiting" | "confirmed" | "cancelled" | "ignored"; by?: "guest" | "staff"; doneAt?: number;
  kind: "dine_in" | "delivery" | "pickup"; stamped?: true;
  sale?: { table: string; mode?: "delivery" | "pickup"; items: Array<{ n: string; q: number; o?: string[]; p?: number; x?: PagerOrderItem["x"] }>; offers?: string[]; offerMinors?: number[];
    prices?: PagerOrder["prices"]; stamp?: true; stampByPhone?: true; groupStamps?: number; readyInMinutes?: number; flagged?: true; repeat?: true };
  who?: { name?: string; phone?: string; details?: string; building?: string; instructions?: string; note?: string };
};
export type ServerDay = { day: string; orders: number; confirmed: number; cancelled: number; ignored: number; money: Record<string, number>; unpriced: number };
export type HistoryAnswer = { today: string; timeZone?: string; keptDays: number; days?: ServerDay[]; since?: string | null; orders: ServerOrder[]; more: string | null; failed?: string[];
  /** Without Pro: only the last `keptDays` days are here, and there are more. */
  locked?: { pro: true } };

export const loadHistory = async (businessId: string, pageId: string, before?: string) => {
  const answer = await ownerGet<HistoryAnswer>(businessId, pageId, `/pager/history${before ? `?before=${before}` : ""}`);
  if (answer.timeZone) keepCafeZone(pageId, answer.timeZone);
  keepShort(pageId, Boolean(answer.locked));
  return answer;
};

/** The café's plan does not have what was asked for (403 `feature_not_entitled`): said as a lock, never as an error to try again. */
export const planRefused = (error: unknown): boolean => error instanceof OwnerAccessError && error.code === "feature_not_entitled";

const shortKey = (pageId: string) => `nextap-history-short:${pageId}`;
/** Whether the last read was short (no Pro), so this phone's own 60 days are cut the same when the café cannot be asked. */
export const wasShort = (pageId: string): boolean => { try { return localStorage.getItem(shortKey(pageId)) !== null; } catch { return false; } };
function keepShort(pageId: string, short: boolean): void {
  try { if (short) localStorage.setItem(shortKey(pageId), "1"); else localStorage.removeItem(shortKey(pageId)); } catch { /* private mode: nothing to keep */ }
}

/** All the lines of a very big order, which one notification cannot carry (the Worker's domain/pager-push.ts cuts them),
 * from the orders the café keeps. For a cut order only. Null when the order is not there or has no more lines; throws when
 * the read fails. */
export async function wholeItems(businessId: string, pageId: string, order: Pick<PagerOrder, "id" | "items">): Promise<PagerOrderItem[] | null> {
  if (!order.id) return null;
  let answer = await loadHistory(businessId, pageId);
  let found = answer.orders.find((one) => one.id === order.id);
  // a busy café's first answer can stop at today while the order came yesterday
  if (!found && answer.more) {
    answer = await loadHistory(businessId, pageId, answer.more);
    found = answer.orders.find((one) => one.id === order.id);
  }
  const items = cleanPagerOrder({ items: found?.sale?.items }).items;
  return items.length > order.items.length ? items : null;
}

/** A listed order: the fields the order card and the CSV take, its local day, and whether it still waits for an answer. */
export type HistoryRow = KeptOrder & { day: string; waiting?: true };

export function fromServer(order: ServerOrder, pageId: string): HistoryRow {
  const sale = order.sale, who = order.who ?? {};
  const state: KeptState | undefined = order.state === "waiting" ? undefined : order.state === "confirmed" ? (order.stamped ? "stamped" : "done") : order.state;
  return {
    key: order.id, id: order.id, pageId, day: order.day, receivedAt: order.at, truncated: 0, table: sale?.table ?? "", name: who.name ?? "", note: who.note ?? "", items: (sale?.items ?? []) as PagerOrderItem[],
    ...(sale?.mode ? { mode: sale.mode } : {}), ...(who.phone ? { phone: who.phone } : {}), ...(who.details ? { details: who.details } : {}), ...(who.building ? { building: who.building } : {}),
    ...(who.instructions ? { instructions: who.instructions } : {}), ...(sale?.offers ? { offers: sale.offers } : {}), ...(sale?.offerMinors ? { offerMinors: sale.offerMinors } : {}),
    // no line has a price: the order has none, not EGP 0 (the Worker's pricesOf)
    ...(sale?.prices && !(sale.items.length && sale.items.every((line) => line.x)) ? { prices: sale.prices } : {}), ...(sale?.stamp ? { stamp: true } : {}), ...(sale?.stampByPhone ? { stampByPhone: true } : {}),
    ...(sale?.groupStamps ? { groupStamps: sale.groupStamps } : {}), ...(sale?.readyInMinutes ? { readyInMinutes: sale.readyInMinutes } : {}),
    ...(sale?.flagged ? { flagged: true } : {}), ...(sale?.repeat ? { repeat: true } : {}), ...(state ? { state } : { waiting: true as const }),
    ...(order.by === "guest" ? { byGuest: true as const } : {}), ...(order.doneAt ? { doneAt: order.doneAt } : {}),
  };
}

export type Range = "today" | "7" | "30" | "all";
export const RANGES: readonly Range[] = ["today", "7", "30", "all"];
/** The ranges a plan without Pro has: its 7 days. */
export const SHORT_RANGES: readonly Range[] = ["today", "7"];

const DAY_MS = 86_400_000;
export const shiftDay = (day: string, by: number): string => new Date(Date.parse(`${day}T00:00:00Z`) + by * DAY_MS).toISOString().slice(0, 10);
/** The phone's own calendar day of a time, as YYYY-MM-DD. */
export function phoneDay(at: number): string {
  const date = new Date(at);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}
/** The café's calendar day of a time, the one the history's days are on; the phone's own until a read has named the zone. */
export const cafeDay = (at: number, timeZone: string | undefined): string =>
  timeZone ? new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(at) : phoneDay(at);
/** The first day of a range ending today; empty for "all". */
export const rangeStart = (range: Range, today: string): string => range === "all" ? "" : range === "today" ? today : shiftDay(today, 1 - Number(range));

export type Totals = { orders: number; cancelled: number; ignored: number; waiting: number; unpriced: number; money: Record<string, number> };
export function totals(days: readonly ServerDay[], from: string): Totals {
  const sum: Totals = { orders: 0, cancelled: 0, ignored: 0, waiting: 0, unpriced: 0, money: {} };
  for (const day of days) {
    if (day.day < from) continue;
    sum.orders += day.orders; sum.cancelled += day.cancelled; sum.ignored += day.ignored; sum.unpriced += day.unpriced;
    sum.waiting += Math.max(0, day.orders - day.confirmed - day.cancelled - day.ignored);
    for (const [currency, minor] of Object.entries(day.money)) sum.money[currency] = (sum.money[currency] ?? 0) + minor;
  }
  return sum;
}

/** What a read of the history has brought: `known` are the ids this phone kept when the read was asked. */
export type HistoryRead = { timeZone?: string | undefined; since: string | null; more: string | null; failed: readonly string[]; known: ReadonlySet<string>; orders: readonly HistoryRow[] };

/** This phone's orders that the account's history does not list, compared by order id, so none drop out of view. A day the
 * history holds is judged only once it is loaded (and readable), and an order that arrived after the read only by the next
 * one. All of them when nothing was read. */
export function onlyOnPhone(kept: readonly KeptOrder[], read: HistoryRead | null): HistoryRow[] {
  const listed = new Set(read?.orders.map((order) => order.id));
  return kept.flatMap((order): HistoryRow[] => {
    const day = cafeDay(order.receivedAt, read?.timeZone ?? cafeZone(order.pageId)), row = { ...order, day };
    if (order.id && listed.has(order.id)) return [];
    // the history has no full order at all, or none this old
    if (!read?.since || day < read.since) return [row];
    const judged = order.id && read.known.has(order.id) && (read.more === null || day >= read.more) && !read.failed.includes(day);
    return judged ? [row] : [];
  });
}

export { money } from "./sales-money";

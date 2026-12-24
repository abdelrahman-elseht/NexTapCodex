// Owns an order as the café's history keeps it (docs/specs/ui-refactor/HISTORY_SCREEN.md): the record written on the order's own
// row, the saved form of one order, how a day's saved orders and the order book's rows come together, a day's totals (money,
// counts and sold items, by hour) and the compressed pack a day's orders are stored as. No database here: the order book
// (order-book-nightly.ts) and the owner's read (order-history.ts) use it through order-history-store.ts.

/** How long full orders (items, name, number) are kept, in days, the day they came included. The daily totals, which name
 * nobody, stay. This is the one setting: the read, the nightly write and the cleanup all use it. */
export const ORDER_RECORD_DAYS = 45;
/** Set to false to keep only money and sold items: nothing that says who ordered is then written. */
export const KEEP_CONTACTS = true;
/** A pack's part holds at most this many bytes before compression, well inside D1's 2 MB row. */
export const PART_BYTES = 1_000_000;
const ITEMS_MAX = 300;

export type RecordLine = { n: string; q: number; o?: string[]; p?: number; x?: string };
export type RecordPrices = { subtotal: number; service: number; tax: number; delivery: number; total: number; currency: string };
/** What was ordered; the same names as the owner app's order (screens/pager-order.tsx), so its card reads it unchanged. */
export type OrderSale = { table: string; mode?: "delivery" | "pickup"; items: RecordLine[]; offers?: string[]; offerMinors?: number[]; prices?: RecordPrices;
  stamp?: true; stampByPhone?: true; groupStamps?: number; readyInMinutes?: number; flagged?: true; repeat?: true };
/** Everything that says who ordered, or that the customer typed. Kept apart from the sale, so it can be left out. */
export type OrderWho = { name?: string; phone?: string; details?: string; building?: string; instructions?: string; note?: string };
export type OrderRecord = { sale: OrderSale; who?: OrderWho };

export type OrderState = "waiting" | "confirmed" | "cancelled" | "ignored";
export type SavedOrder = { id: string; at: number; state: OrderState; by?: "guest" | "staff"; doneAt?: number; kind: "dine_in" | "delivery" | "pickup";
  stamped?: true; sale?: OrderSale; who?: OrderWho };

/** The parts of a push message (domain/pager-push.ts PagerMessage) an order's record is made of. */
export type SentOrder = {
  tableNumber?: string | undefined; mode?: "delivery" | "pickup" | undefined; customerName?: string | undefined; phone?: string | undefined; details?: string | undefined;
  building?: string | undefined; instructions?: string | undefined; note?: string | undefined; offers?: string[] | undefined; offerMinors?: number[] | undefined;
  prices?: { subtotalMinor: number; serviceMinor: number; taxMinor: number; deliveryFeeMinor: number; totalMinor: number; currency: string } | undefined;
  items: Array<{ name: string; quantity: number; options?: string[] | undefined; minor?: number | undefined; problem?: string | undefined }>;
  stamp?: boolean | undefined; stampByPhone?: boolean | undefined; groupStamps?: number | undefined; readyInMinutes?: number | null | undefined;
};

export function orderRecord(sent: SentOrder): OrderRecord {
  const prices = sent.prices;
  const sale: OrderSale = { table: sent.tableNumber ?? "", ...(sent.mode ? { mode: sent.mode } : {}),
    items: sent.items.map((item) => ({ n: item.name, q: item.quantity, ...(item.options?.length ? { o: item.options } : {}),
      ...(item.minor !== undefined ? { p: item.minor } : {}), ...(item.problem ? { x: item.problem } : {}) })),
    ...(sent.offers?.length ? { offers: sent.offers, ...(sent.offerMinors?.length === sent.offers.length ? { offerMinors: sent.offerMinors } : {}) } : {}),
    ...(prices ? { prices: { subtotal: prices.subtotalMinor, service: prices.serviceMinor, tax: prices.taxMinor, delivery: prices.deliveryFeeMinor, total: prices.totalMinor,
      currency: prices.currency } } : {}),
    ...(sent.stamp ? { stamp: true as const } : {}), ...(sent.stampByPhone ? { stampByPhone: true as const } : {}), ...(sent.groupStamps ? { groupStamps: sent.groupStamps } : {}),
    ...(sent.readyInMinutes ? { readyInMinutes: sent.readyInMinutes } : {}) };
  const who: OrderWho = { ...(sent.customerName ? { name: sent.customerName } : {}), ...(sent.phone ? { phone: sent.phone } : {}), ...(sent.details ? { details: sent.details } : {}),
    ...(sent.building ? { building: sent.building } : {}), ...(sent.instructions ? { instructions: sent.instructions } : {}), ...(sent.note ? { note: sent.note } : {}) };
  return { sale, ...(KEEP_CONTACTS && Object.keys(who).length ? { who } : {}) };
}

/** The record as the order's row holds it. It names its order, so a record left behind on a row that a later order took over
 * (a Worker rolled back to a release that does not know the column) is never read as that order's. */
export const recordText = (id: string, record: OrderRecord | null | undefined): string | null => record ? JSON.stringify({ i: id, s: record.sale, ...(record.who ? { w: record.who } : {}) }) : null;

function readRecord(id: string, text: string | null | undefined): OrderRecord | null {
  if (!text) return null;
  try {
    const value = JSON.parse(text) as { i?: unknown; s?: OrderSale; w?: OrderWho };
    return value.i === id && value.s && Array.isArray(value.s.items) ? { sale: value.s, ...(value.w ? { who: value.w } : {}) } : null;
  } catch {
    return null;
  }
}

/** The order book columns a saved order is read from. */
export type HistoryRow = { id: string; state: string; table_key: string; created_at: number; closed_at: number | null; guest_cancelled: number; staff: number | null;
  stamped: string | null; record: string | null };
export const HISTORY_COLUMNS = "id,state,table_key,created_at,closed_at,guest_cancelled,staff_cancelled_at AS staff,claim_stamped_at AS stamped,record";

/** One order as it stands on its row. Not for a 'blocked' row, which is no order. */
export function savedOrder(row: HistoryRow): SavedOrder {
  const cancelledBy = row.state !== "done" ? null : Number(row.guest_cancelled) === 1 ? "guest" as const : row.staff ? "staff" as const : null;
  const state: OrderState = row.state === "ignored" ? "ignored" : row.state !== "done" ? "waiting" : cancelledBy ? "cancelled" : "confirmed";
  const record = readRecord(row.id, row.record);
  return { id: row.id, at: Number(row.created_at), state, ...(cancelledBy ? { by: cancelledBy } : {}),
    ...(state === "confirmed" && row.closed_at != null ? { doneAt: Number(row.closed_at) } : {}),
    kind: row.table_key.startsWith("D:") ? "delivery" : row.table_key.startsWith("P:") ? "pickup" : "dine_in",
    ...(row.stamped ? { stamped: true as const } : {}), ...(record ? { sale: record.sale, ...(record.who ? { who: record.who } : {}) } : {}) };
}

const byTime = (a: SavedOrder, b: SavedOrder) => a.at - b.at || a.id.localeCompare(b.id);
export const sameOrders = (a: readonly SavedOrder[], b: readonly SavedOrder[]) => a.length === b.length && JSON.stringify(a) === JSON.stringify(b);

/**
 * The days the rows fall on, each with its saved orders and what the rows say now: a row wins over its saved copy (a later
 * confirm or cancel), an order with no record on its row keeps the saved one, and an order stays in the day it was first
 * saved under, so a changed time zone never counts it twice.
 */
export function mergeDays(saved: ReadonlyMap<string, SavedOrder[]>, rows: readonly SavedOrder[], dayOf: (at: number) => string): Map<string, SavedOrder[]> {
  const savedDay = new Map<string, string>();
  for (const [day, orders] of saved) for (const order of orders) savedDay.set(order.id, day);
  const days = new Map<string, Map<string, SavedOrder>>();
  for (const row of rows) {
    const day = savedDay.get(row.id) ?? dayOf(row.at);
    let orders = days.get(day);
    if (!orders) days.set(day, orders = new Map((saved.get(day) ?? []).map((order) => [order.id, order])));
    const before = orders.get(row.id);
    orders.set(row.id, !row.sale && before?.sale ? { ...row, sale: before.sale, ...(before.who ? { who: before.who } : {}) } : row);
  }
  return new Map([...days].map(([day, orders]) => [day, [...orders.values()].sort(byTime)]));
}

/** A day's sales money: confirmed orders only, what the customer pays (delivery fee, service and tax included), per currency;
 * `unpriced`: confirmed orders that came with no price; `hours`: the money of each local hour. */
export type DaySales = { total: Record<string, number>; unpriced: number; hours: Record<string, Record<string, number>> };
/** A sold item: its name as it was sold, how many, their price (minor units), and how many in each local hour. */
export type DayItem = [name: string, quantity: number, minor: number, hours: Record<string, number>];
export type DaySummary = { orders: number; confirmed: number; cancelled: number; ignored: number; dineIn: number; delivery: number; pickup: number; stamped: number;
  byHour: number[]; medianConfirmSeconds: number | null; sales: DaySales; items: DayItem[] };

export function summarise(orders: readonly SavedOrder[], hourOf: (at: number) => number): DaySummary {
  const day: DaySummary = { orders: 0, confirmed: 0, cancelled: 0, ignored: 0, dineIn: 0, delivery: 0, pickup: 0, stamped: 0, byHour: new Array<number>(24).fill(0),
    medianConfirmSeconds: null, sales: { total: {}, unpriced: 0, hours: {} }, items: [] };
  const waits: number[] = [], items = new Map<string, DayItem>();
  for (const order of orders) {
    const hour = hourOf(order.at);
    day.orders += 1;
    day.byHour[hour]! += 1;
    day[order.kind === "dine_in" ? "dineIn" : order.kind] += 1;
    if (order.stamped) day.stamped += 1;
    if (order.state === "ignored") { day.ignored += 1; continue; }
    if (order.state === "cancelled") { day.cancelled += 1; continue; }
    if (order.state !== "confirmed") continue;
    day.confirmed += 1;
    if (order.doneAt !== undefined) waits.push(order.doneAt - order.at);
    const prices = order.sale?.prices;
    if (prices) {
      day.sales.total[prices.currency] = (day.sales.total[prices.currency] ?? 0) + prices.total;
      const hours = day.sales.hours[prices.currency] ??= {};
      hours[hour] = (hours[hour] ?? 0) + prices.total;
    } else day.sales.unpriced += 1;
    for (const line of order.sale?.items ?? []) {
      if (line.x) continue;   // left out of the total: not sold
      let item = items.get(line.n);
      if (!item) items.set(line.n, item = [line.n, 0, 0, {}]);
      item[1] += line.q;
      item[2] += line.p ?? 0;
      item[3][hour] = (item[3][hour] ?? 0) + line.q;
    }
  }
  waits.sort((a, b) => a - b);
  day.medianConfirmSeconds = waits.length ? Math.round(waits[Math.floor(waits.length / 2)]! / 1000) : null;
  day.items = [...items.values()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, ITEMS_MAX);
  return day;
}

const bytes = async (stream: ReadableStream<Uint8Array>) => new Uint8Array(await new Response(stream).arrayBuffer());
const through = (data: Uint8Array, transform: CompressionStream | DecompressionStream) =>
  bytes(new Response(data as Uint8Array<ArrayBuffer>).body!.pipeThrough(transform as unknown as TransformStream<Uint8Array, Uint8Array>));

/** A day's orders as compressed parts, each a JSON list; an order is never split. */
export async function packOrders(orders: readonly SavedOrder[]): Promise<Array<{ orders: number; data: Uint8Array }>> {
  const encoder = new TextEncoder(), groups: string[][] = [];
  let size = 0;
  for (const order of orders) {
    const text = JSON.stringify(order), length = encoder.encode(text).length + 1;
    if (!groups.length || size + length > PART_BYTES) { groups.push([]); size = 2; }
    groups[groups.length - 1]!.push(text);
    size += length;
  }
  return Promise.all(groups.map(async (group) => ({ orders: group.length, data: await through(encoder.encode(`[${group.join(",")}]`), new CompressionStream("gzip")) })));
}

/** One part's orders. D1 gives a BLOB back as an array of numbers. */
export async function unpackOrders(data: ArrayBuffer | Uint8Array | number[]): Promise<SavedOrder[]> {
  const packed = data instanceof Uint8Array ? data : new Uint8Array(data);
  return JSON.parse(new TextDecoder().decode(await through(packed, new DecompressionStream("gzip")))) as SavedOrder[];
}

/** A local day (YYYY-MM-DD) moved by whole days. */
export const shiftDay = (day: string, by: number): string => new Date(Date.parse(`${day}T00:00:00Z`) + by * 86_400_000).toISOString().slice(0, 10);
/** The oldest local day whose full orders are still kept when today is `today`. */
export const oldestKeptDay = (today: string): string => shiftDay(today, 1 - ORDER_RECORD_DAYS);

// Owns D1's side of order history: the daily totals (page_order_days) and the day packs of full orders (page_order_records,
// migration 0058). Every statement names the page. The rules over them are order-records.ts, order-book-nightly.ts and
// order-history.ts. A pack holds customers' names and numbers: nothing here logs a row or an error's message.
import { gunzipText, gzipText } from "./gzip-text";
import type { D1Database, D1PreparedStatement } from "@cloudflare/workers-types";
import type { DaySummary } from "./order-day-summary";
import { oldestKeptDay, packOrders, shiftDay, unpackOrders, type SavedOrder } from "./order-records";

/** A day's totals as they are stored. */
export type StoredDay = { day: string; orders: number; confirmed: number; cancelled: number; ignored: number; blocked: number; sales: string | null };

const STORED_DAY = "SELECT day,orders,confirmed,cancelled,ignored,blocked,sales_json AS sales FROM page_order_days WHERE page_id=?";

export async function storedDays(db: D1Database, pageId: string, from: string, to: string): Promise<Map<string, StoredDay>> {
  const rows = await db.prepare(`${STORED_DAY} AND day>=? AND day<=? ORDER BY day`).bind(pageId, from, to).all<StoredDay>();
  return new Map((rows.results ?? []).map((row) => [row.day, row]));
}

/** Every day the page has totals for, oldest first: what "All" adds up. One small row a day. */
export async function allStoredDays(db: D1Database, pageId: string): Promise<StoredDay[]> {
  return (await db.prepare(`${STORED_DAY} ORDER BY day`).bind(pageId).all<StoredDay>()).results ?? [];
}

/** A day's totals with the parts the Sales page reads. */
export type StoredSalesDay = StoredDay & { byHour: string; confirmSeconds: number | null; items: string | null };

/** The days from `from` on (every day without it), oldest first: the Sales page's one read of the totals. */
export async function storedSalesDays(db: D1Database, pageId: string, from: string | null): Promise<StoredSalesDay[]> {
  const rows = (await db.prepare(`SELECT day,orders,confirmed,cancelled,ignored,blocked,sales_json AS sales,by_hour AS byHour,median_confirm_seconds AS confirmSeconds,
      items_json AS items,items_gz AS packed FROM page_order_days WHERE page_id=? AND day>=? ORDER BY day`).bind(pageId, from ?? "")
    .all<StoredSalesDay & { packed: number[] | ArrayBuffer | null }>()).results ?? [];
  return Promise.all(rows.map(async ({ packed, ...row }) => {
    if (row.items !== null || !packed) return row;
    try { return { ...row, items: await gunzipText(packed) }; } catch {
      // the day's money and counts still show; only its items are missing
      console.error(JSON.stringify({ code: "order_day_items_unreadable", pageId, day: row.day }));
      return row;
    }
  }));
}

/** The days that have a pack, newest first, from `from` up to before `before`, with their order counts. */
export async function packedDays(db: D1Database, pageId: string, from: string, before: string): Promise<Array<{ day: string; orders: number }>> {
  return (await db.prepare("SELECT day,SUM(orders) AS orders FROM page_order_records WHERE page_id=? AND day>=? AND day<? GROUP BY day ORDER BY day DESC")
    .bind(pageId, from, before).all<{ day: string; orders: number }>()).results ?? [];
}

/** The saved orders of each day from `from` to `to`, both included. A part that cannot be read is left out and its day is
 * added to `broken`: the caller shows the rest, and never writes over that day. Only the error's name is logged, as a
 * message can quote the order. */
export async function readPacks(db: D1Database, pageId: string, from: string, to: string, broken = new Set<string>()): Promise<Map<string, SavedOrder[]>> {
  const rows = await db.prepare("SELECT day,part,data FROM page_order_records WHERE page_id=? AND day>=? AND day<=? ORDER BY day,part")
    .bind(pageId, from, to).all<{ day: string; part: number; data: number[] | ArrayBuffer }>();
  const days = new Map<string, SavedOrder[]>();
  for (const row of rows.results ?? []) {
    let orders: SavedOrder[];
    try {
      orders = await unpackOrders(row.data);
      if (!Array.isArray(orders)) throw new TypeError("not_a_list");
    } catch (error) {
      broken.add(row.day);
      console.error(JSON.stringify({ code: "order_pack_unreadable", pageId, day: row.day, part: row.part, cause: error instanceof Error ? error.name : "unknown" }));
      continue;
    }
    const day = days.get(row.day);
    if (day) day.push(...orders); else days.set(row.day, orders);
  }
  return days;
}

/** The writes of one day: its totals and, unless it is already past keeping, its pack. A second run writes the same rows. */
export async function dayWrites(db: D1Database, pageId: string, day: string, summary: DaySummary, blocked: number, orders: readonly SavedOrder[] | null, at: string): Promise<D1PreparedStatement[]> {
  const statements = [db.prepare(`INSERT INTO page_order_days (page_id,day,orders,confirmed,cancelled,ignored,blocked,dine_in,delivery,pickup,stamped,
      by_hour,median_confirm_seconds,updated_at,sales_json,items_json) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(page_id,day) DO UPDATE SET orders=excluded.orders,confirmed=excluded.confirmed,cancelled=excluded.cancelled,ignored=excluded.ignored,
      blocked=excluded.blocked,dine_in=excluded.dine_in,delivery=excluded.delivery,pickup=excluded.pickup,stamped=excluded.stamped,by_hour=excluded.by_hour,
      median_confirm_seconds=excluded.median_confirm_seconds,updated_at=excluded.updated_at,sales_json=excluded.sales_json,items_json=excluded.items_json`)
    .bind(pageId, day, summary.orders, summary.confirmed, summary.cancelled, summary.ignored, blocked, summary.dineIn, summary.delivery, summary.pickup, summary.stamped,
      JSON.stringify(summary.byHour), summary.medianConfirmSeconds, at, JSON.stringify(summary.sales), JSON.stringify(summary.items))];
  if (!orders?.length) return statements;
  const parts = await packOrders(orders);
  statements.push(db.prepare("DELETE FROM page_order_records WHERE page_id=? AND day=? AND part>=?").bind(pageId, day, parts.length));
  parts.forEach((part, index) => statements.push(db.prepare(`INSERT INTO page_order_records (page_id,day,part,orders,data,updated_at) VALUES (?,?,?,?,?,?)
    ON CONFLICT(page_id,day,part) DO UPDATE SET orders=excluded.orders,data=excluded.data,updated_at=excluded.updated_at`)
    .bind(pageId, day, index, part.orders, part.data, at)));
  return statements;
}

/** The cleanup (scheduled-work.ts): removes every page's packs that are past keeping. Days are each page's own local days,
 * so one day of slack covers the time zones: a pack goes 45 to 46 days after its orders came. */
export async function pruneOrderRecords(db: D1Database, now: Date): Promise<number> {
  const before = shiftDay(oldestKeptDay(now.toISOString().slice(0, 10)), -1);
  return (await db.prepare("DELETE FROM page_order_records WHERE day<?").bind(before).run()).meta.changes ?? 0;
}

/** Days packed by one nightly cleanup, in rounds of PACK_ROUND. */
const PACK_ROUND = 50, PACK_ROUNDS = 40;

/** The cleanup (scheduled-work.ts): a day past the full orders' keeping is never written again, so its sold items (the largest
 * part of the row) are kept compressed from then on. storedSalesDays reads both forms. Returns the days packed. */
export async function packOldDayItems(db: D1Database, now: Date): Promise<number> {
  const before = shiftDay(oldestKeptDay(now.toISOString().slice(0, 10)), -1);
  let packed = 0;
  for (let round = 0; round < PACK_ROUNDS; round += 1) {
    const rows = (await db.prepare("SELECT page_id AS pageId,day,items_json AS items FROM page_order_days WHERE day<? AND items_json IS NOT NULL LIMIT ?")
      .bind(before, PACK_ROUND).all<{ pageId: string; day: string; items: string }>()).results ?? [];
    if (!rows.length) break;
    // the text goes in the same statement that writes its packed form, and only while it is still that text
    await db.batch(await Promise.all(rows.map(async (row) => db.prepare("UPDATE page_order_days SET items_gz=?,items_json=NULL WHERE page_id=? AND day=? AND items_json=?")
      .bind(await gzipText(row.items), row.pageId, row.day, row.items))));
    packed += rows.length;
    if (rows.length < PACK_ROUND) break;
  }
  return packed;
}

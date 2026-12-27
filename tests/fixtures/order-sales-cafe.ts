// A café for the Sales tests: order rows in Node's SQLite, D1 with the real tables, orders built as the Worker writes them.
import { DatabaseSync } from "node:sqlite";
import { expect } from "vitest";
import { migrateOrderBook, OrderBook, type OrderSql } from "../../workers/phase1-foundation/src/domain/order-book";
import { orderRecord, type SentOrder, type SoldDetail } from "../../workers/phase1-foundation/src/domain/order-records";
import { readRegulars, readSales } from "../../workers/phase1-foundation/src/domain/order-sales";
import type { SalesData } from "../../apps/owner/order-history/sales";
import { historyD1 } from "./order-history-d1";

function memorySql(): OrderSql {
  const file = new DatabaseSync(":memory:");
  const bind = (args: unknown[]) => args.map((value) => value === undefined ? null : value) as never[];
  return {
    all: async <T>(query: string, ...args: unknown[]) => {
      const statement = file.prepare(query);
      if (statement.columns().length > 0) return statement.all(...bind(args)) as T[];
      statement.run(...bind(args));
      return [] as T[];
    },
    run: async (query: string, ...args: unknown[]) => Number(file.prepare(query).run(...bind(args)).changes) };
}

export const CAIRO = "Africa/Cairo";
/** A time on 2026-12-`day` in Cairo (UTC+2 in December). 2026-12-01 is a Tuesday. */
export const at = (day: number, hour: number, minute = 0) => Date.UTC(2026, 11, day, hour - 2, minute);
export const night = (day: number) => at(day + 1, 0, 15);

export type Line = { name: string; id?: string; quantity?: number; minor?: number | undefined; options?: string[]; optionMinors?: number[]; members?: string[]; problem?: string };
export function order(lines: Line[], extra: Partial<SentOrder> & { total?: number | null; offers?: string[]; offerIds?: string[]; offerMinors?: number[] } = {}) {
  const { total, offerIds, ...rest } = extra;
  const sum = total === undefined ? lines.reduce((all, line) => all + (line.problem ? 0 : line.minor ?? 0), 0) : total;
  const sent: SentOrder = { tableNumber: "4", items: lines.map((line) => ({ name: line.name, quantity: line.quantity ?? 1, minor: line.minor, options: line.options, problem: line.problem })),
    ...(sum === null ? {} : { prices: { subtotalMinor: sum, serviceMinor: 0, taxMinor: 0, deliveryFeeMinor: 0, totalMinor: sum, currency: "EGP" } }), ...rest };
  const detail: SoldDetail = { lines: lines as SoldDetail["lines"], offerIds: offerIds ?? [] };
  return orderRecord(sent, detail);
}
export const latte = (extra: Partial<Line> = {}): Line => ({ name: "Latte", id: "latte", minor: 7_000, ...extra });
export const cake = (extra: Partial<Line> = {}): Line => ({ name: "Cheesecake", id: "cake", minor: 9_000, ...extra });

export async function cafe(pageId = "page-1", d1 = historyD1()) {
  const book = new OrderBook(memorySql(), pageId);
  await migrateOrderBook((book as unknown as { sql: OrderSql }).sql);
  let device = 0;
  const send = async (id: string, now: number, record = order([latte()]), answer: "done" | "ignore" | null = "done", table = "") => {
    const result = await book.guard({ table: table || (record.sale.mode ? `${record.sale.mode === "delivery" ? "D" : "P"}:${device}` : String(device)), device: `d${device += 1}`, orderId: id, now, timeZone: CAIRO, record, limits: { tableWaitingMax: 9, phoneGapMinutes: 0 } });
    expect(result.ok, id).toBe(true);
    if (answer) await book.mark(id, answer, "Mona", now + 90_000);
  };
  const read = async (now: number, all = false): Promise<SalesData> => ({ ...await readSales(d1.db, book, pageId, { timeZone: CAIRO, now, all }), since: "2026-10-01", menu: [] });
  const regulars = (now: number, from?: string, weekday?: number) => readRegulars(d1.db, book, pageId, { timeZone: CAIRO, now, from, weekday });
  return { book, d1, send, read, regulars };
}

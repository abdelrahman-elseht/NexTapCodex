// Owns the order-check Durable Object (Phase 3 cost plan): one object per page, named by the page id, holding that page's
// orders in its own SQLite (domain/order-book.ts has the rules). The staff Worker owns the class; the owner Worker binds
// it by the staff Worker's script name, so both reach the same objects. The schema is migrated inside
// blockConcurrencyWhile before any call, from the version kept in the object. Once orders exist the object wakes itself
// each night after the page's local midnight: it writes yesterday's totals to D1 (page_order_days), then removes rows past
// retention, and stops waking when no row is left. Only the Worker entries (index.ts, demo-host.ts, app-host.ts) import
// this file, because "cloudflare:workers" exists only in the Workers runtime. The class ships one release before the
// routes use it, because Cloudflare cannot roll a Worker back across a class change: the release that switches orders to
// it can then be rolled back to the one before.
import { DurableObject } from "cloudflare:workers";
import type { D1Database } from "@cloudflare/workers-types";
import { migrateOrderBook, nextNightlyRun, OrderBook, type OrderBookApi, type OrderSql } from "./domain/order-book";
import { guardRetentionMs } from "./domain/pager-order-guard";

type ObjectEnv = { DB: D1Database };

/** SQLite takes no undefined; an absent value is stored as NULL, as d1OrderSql does. */
const bindable = (value: unknown) => value === undefined ? null : value;

/** The object's SQLite as an OrderSql (each call runs at once; no other event runs between two of them). */
function storageSql(sql: SqlStorage): OrderSql {
  return {
    all: async <T>(query: string, ...args: unknown[]) => sql.exec(query, ...args.map(bindable)).toArray() as unknown as T[],
    run: async (query: string, ...args: unknown[]) => {
      const cursor = sql.exec(query, ...args.map(bindable));
      cursor.toArray();
      return cursor.rowsWritten;
    },
  };
}

export class OrderBookObject extends DurableObject<ObjectEnv> {
  private readonly sql: OrderSql;
  private book: OrderBook | null = null;
  private alarmSet = false;

  constructor(ctx: DurableObjectState, env: ObjectEnv) {
    super(ctx, env);
    this.sql = storageSql(ctx.storage.sql);
    void ctx.blockConcurrencyWhile(async () => { await migrateOrderBook(this.sql); });
  }

  /** The page's book; the page id is kept so the nightly run knows which page it writes for. */
  private async of(pageId: string): Promise<OrderBook> {
    if (this.book?.pageId === pageId) return this.book;
    if (this.book) throw new Error("order_book_wrong_page");
    const kept = (await this.sql.all<{ value: string }>("SELECT value FROM order_book_meta WHERE name='page'"))[0]?.value;
    if (kept && kept !== pageId) throw new Error("order_book_wrong_page");
    if (!kept) await this.sql.run("INSERT INTO order_book_meta (name,value) VALUES ('page',?)", pageId);
    this.book = new OrderBook(this.sql, pageId);
    return this.book;
  }

  /** After a new row: makes sure the nightly run is set (one storage read per object start). */
  private async wake(book: OrderBook): Promise<void> {
    if (this.alarmSet) return;
    if ((await this.ctx.storage.getAlarm()) === null) await this.ctx.storage.setAlarm(nextNightlyRun(Date.now(), await book.timeZone()));
    this.alarmSet = true;
  }

  async guard(pageId: string, ...args: Parameters<OrderBookApi["guard"]>) {
    const book = await this.of(pageId);
    const result = await book.guard(...args);
    await this.wake(book);
    return result;
  }
  async takeScanned(pageId: string, ...args: Parameters<OrderBookApi["takeScanned"]>) {
    const book = await this.of(pageId);
    const result = await book.takeScanned(...args);
    if (result === "taken") await this.wake(book);
    return result;
  }
  async release(pageId: string, ...args: Parameters<OrderBookApi["release"]>) { return (await this.of(pageId)).release(...args); }
  async sentBy(pageId: string, ...args: Parameters<OrderBookApi["sentBy"]>) { return (await this.of(pageId)).sentBy(...args); }
  async mark(pageId: string, ...args: Parameters<OrderBookApi["mark"]>) { return (await this.of(pageId)).mark(...args); }
  async state(pageId: string, ...args: Parameters<OrderBookApi["state"]>) { return (await this.of(pageId)).state(...args); }
  async cancel(pageId: string, ...args: Parameters<OrderBookApi["cancel"]>) { return (await this.of(pageId)).cancel(...args); }
  async claimByPhone(pageId: string, ...args: Parameters<OrderBookApi["claimByPhone"]>) { return (await this.of(pageId)).claimByPhone(...args); }
  async takeClaim(pageId: string, ...args: Parameters<OrderBookApi["takeClaim"]>) { return (await this.of(pageId)).takeClaim(...args); }
  async confirm(pageId: string, ...args: Parameters<OrderBookApi["confirm"]>) { return (await this.of(pageId)).confirm(...args); }
  async guestView(pageId: string, ...args: Parameters<OrderBookApi["guestView"]>) { return (await this.of(pageId)).guestView(...args); }
  async dropClaim(pageId: string, ...args: Parameters<OrderBookApi["dropClaim"]>) { return (await this.of(pageId)).dropClaim(...args); }
  async closeGroup(pageId: string, ...args: Parameters<OrderBookApi["closeGroup"]>) { return (await this.of(pageId)).closeGroup(...args); }
  async handBack(pageId: string, ...args: Parameters<OrderBookApi["handBack"]>) { return (await this.of(pageId)).handBack(...args); }
  async keepStamped(pageId: string, ...args: Parameters<OrderBookApi["keepStamped"]>) { return (await this.of(pageId)).keepStamped(...args); }
  async finishStamp(pageId: string, ...args: Parameters<OrderBookApi["finishStamp"]>) { return (await this.of(pageId)).finishStamp(...args); }
  async takeGroup(pageId: string, ...args: Parameters<OrderBookApi["takeGroup"]>) { return (await this.of(pageId)).takeGroup(...args); }
  async putBackGroup(pageId: string, ...args: Parameters<OrderBookApi["putBackGroup"]>) { return (await this.of(pageId)).putBackGroup(...args); }

  /** The nightly run: yesterday's totals to D1, then the rows past retention go. A failed D1 write throws before the
   * prune, so the runtime retries the alarm and no row is removed before its day is counted. */
  async alarm(): Promise<void> {
    const pageId = (await this.sql.all<{ value: string }>("SELECT value FROM order_book_meta WHERE name='page'"))[0]?.value;
    if (!pageId) return;
    const book = await this.of(pageId);
    const now = Date.now();
    await book.nightly(this.env.DB, now);
    await book.prune(now - guardRetentionMs);
    this.alarmSet = false;
    if (await book.hasRows()) { await this.ctx.storage.setAlarm(nextNightlyRun(now, await book.timeZone())); this.alarmSet = true; }
  }
}

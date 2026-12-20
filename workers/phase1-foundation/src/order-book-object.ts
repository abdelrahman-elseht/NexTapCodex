// Owns the order-check Durable Object (Phase 3 cost plan): one object per page, named by the page id, holding that page's
// orders in its own SQLite (domain/order-book.ts has the rules). The staff Worker owns the class; the owner Worker binds
// it by the staff Worker's script name, so both reach the same objects. The schema is migrated inside
// blockConcurrencyWhile before any call, from the version kept in the object. Once orders exist the object wakes itself
// each night after the page's local midnight: it writes yesterday's totals to D1 (page_order_days), then removes rows past
// retention, and stops waking when no row is left. Only the Worker entries (index.ts, demo-host.ts, app-host.ts) import
// this file, because "cloudflare:workers" exists only in the Workers runtime. The class ships one release before the
// routes use it, because Cloudflare cannot roll a Worker back across a class change: the release that switches orders to
// it can then be rolled back to the one before.
// The guest's pager (owner, Dec 20): a guest page that sent an order keeps one WebSocket open here (routes/pager.ts
// /live), tagged with its order id and accepted with the Hibernation API, so an open connection costs nothing while the
// object sleeps. The object sends the order's view when the page connects and again whenever staff confirm, ignore, cancel
// or mark it ready, the guest cancels it, or a stamp is given or taken back (outgoing messages are free). The guest page
// sends one message only: its push subscription (domain/guest-pager.ts). Ping and pong never wake the object.
import { DurableObject } from "cloudflare:workers";
import type { D1Database } from "@cloudflare/workers-types";
import { migrateOrderBook, nextNightlyRun, OrderBook, type OrderBookApi, type OrderSql } from "./domain/order-book";
import { liveSubscription, type GuestStampView, type LiveMessage } from "./domain/guest-pager";
import { guardRetentionMs } from "./domain/pager-order-guard";

type ObjectEnv = { DB: D1Database };
/** Live connections one order keeps: a guest page open in a second tab or reconnecting is fine, more is not. */
const liveMax = 3;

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
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
  }

  /** The order's live connections (at most liveMax per order; an older one closes when a newer one opens). */
  private live(orderId: string): WebSocket[] { return this.ctx.getWebSockets(orderId); }

  private send(orderId: string, message: LiveMessage): void {
    const text = JSON.stringify(message);
    for (const ws of this.live(orderId)) { try { ws.send(text); } catch { /* a closed connection reconnects */ } }
  }

  /** Sends the order's view to its live connections; one read, and only when a page is connected. */
  private async tell(book: OrderBook, orderId: string): Promise<void> {
    if (!this.live(orderId).length) return;
    const view = await book.view(orderId);
    if (view) this.send(orderId, { type: "state", now: Date.now(), ...view });
  }

  /** The guest page's live connection (routes/pager.ts /live checked the request and names the page and the order). */
  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const pageId = url.searchParams.get("page") ?? "", orderId = url.searchParams.get("order") ?? "";
    if (request.headers.get("Upgrade") !== "websocket" || !pageId || !/^[0-9a-f-]{36}$/.test(orderId)) return new Response(null, { status: 400 });
    const book = await this.of(pageId);
    const view = await book.view(orderId);
    if (!view) return new Response(null, { status: 404 });
    const open = this.live(orderId);
    for (const old of open.slice(0, Math.max(0, open.length - liveMax + 1))) { try { old.close(4000, "replaced"); } catch { /* already closed */ } }
    const [client, server] = Object.values(new WebSocketPair()) as [WebSocket, WebSocket];
    this.ctx.acceptWebSocket(server, [orderId]);
    server.serializeAttachment({ pageId, orderId });
    server.send(JSON.stringify({ type: "state", now: Date.now(), ...view } satisfies LiveMessage));
    return new Response(null, { status: 101, webSocket: client });
  }

  /** The guest page's push subscription; anything else is ignored. One write when it is kept. */
  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    const push = liveSubscription(message);
    const at = ws.deserializeAttachment() as { pageId?: string; orderId?: string } | null;
    if (!push || !at?.pageId || !at.orderId) return;
    const kept = await (await this.of(at.pageId)).savePush(at.orderId, push);
    try { ws.send(JSON.stringify({ type: "push", ok: kept })); } catch { /* closed */ }
  }

  async webSocketClose(ws: WebSocket, code: number): Promise<void> {
    try { ws.close(code >= 1000 && code < 5000 && ![1004, 1005, 1006, 1015].includes(code) ? code : 1000); } catch { /* already closed */ }
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    try { ws.close(1011); } catch { /* already closed */ }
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
  async mark(pageId: string, ...args: Parameters<OrderBookApi["mark"]>) {
    const book = await this.of(pageId);
    const result = await book.mark(...args);
    if (result.ok && !("already" in result)) await this.tell(book, args[0]);
    return result;
  }
  async ready(pageId: string, ...args: Parameters<OrderBookApi["ready"]>) {
    const book = await this.of(pageId);
    const result = await book.ready(...args);
    if (result.ok && !("already" in result)) await this.tell(book, args[0]);
    return result;
  }
  async state(pageId: string, ...args: Parameters<OrderBookApi["state"]>) { return (await this.of(pageId)).state(...args); }
  async view(pageId: string, ...args: Parameters<OrderBookApi["view"]>) { return (await this.of(pageId)).view(...args); }
  async savePush(pageId: string, ...args: Parameters<OrderBookApi["savePush"]>) { return (await this.of(pageId)).savePush(...args); }
  async stampedClaim(pageId: string, ...args: Parameters<OrderBookApi["stampedClaim"]>) { return (await this.of(pageId)).stampedClaim(...args); }
  async cancel(pageId: string, ...args: Parameters<OrderBookApi["cancel"]>) {
    const book = await this.of(pageId);
    const result = await book.cancel(...args);
    if ("cancelled" in result) await this.tell(book, args[0]);
    return result;
  }
  async claimByPhone(pageId: string, ...args: Parameters<OrderBookApi["claimByPhone"]>) { return (await this.of(pageId)).claimByPhone(...args); }
  async takeClaim(pageId: string, ...args: Parameters<OrderBookApi["takeClaim"]>) { return (await this.of(pageId)).takeClaim(...args); }
  async handBack(pageId: string, ...args: Parameters<OrderBookApi["handBack"]>) { return (await this.of(pageId)).handBack(...args); }
  async keepStamped(pageId: string, ...args: Parameters<OrderBookApi["keepStamped"]>) { return (await this.of(pageId)).keepStamped(...args); }
  async finishStamp(pageId: string, ...args: Parameters<OrderBookApi["finishStamp"]>) {
    const book = await this.of(pageId);
    await book.finishStamp(...args);
    // the stamp reaches a guest page that is connected now; one that is not reads it from the loyalty card route later
    const guest: GuestStampView | null | undefined = args[3];
    if (guest) this.send(args[0], { type: "stamp", ...guest });
    await this.tell(book, args[0]);
  }
  async takeGroup(pageId: string, ...args: Parameters<OrderBookApi["takeGroup"]>) { return (await this.of(pageId)).takeGroup(...args); }
  async putBackGroup(pageId: string, ...args: Parameters<OrderBookApi["putBackGroup"]>) { return (await this.of(pageId)).putBackGroup(...args); }
  async staffCancel(pageId: string, ...args: Parameters<OrderBookApi["staffCancel"]>) {
    const book = await this.of(pageId);
    const result = await book.staffCancel(...args);
    if (result.ok && !result.again) await this.tell(book, args[0]);
    return result;
  }
  async stampRemoved(pageId: string, ...args: Parameters<OrderBookApi["stampRemoved"]>) {
    await (await this.of(pageId)).stampRemoved(...args);
    this.send(args[0], { type: "unstamped" });
  }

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

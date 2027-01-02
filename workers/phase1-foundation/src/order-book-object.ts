// Owns the order-check Durable Object (Phase 3 cost plan): one object per page, named by the page id, holding that page's
// orders in its own SQLite (domain/order-book.ts has the rules). The staff Worker owns the class; the owner Worker binds
// it by the staff Worker's script name, so both reach the same objects. The schema is migrated inside
// blockConcurrencyWhile before any call, from the version kept in the object. Once orders exist the object wakes itself
// each night after the page's local midnight: it writes yesterday's totals and orders to D1 (page_order_days,
// page_order_records), then removes rows past
// retention, and stops waking when no row is left. Only the Worker entries (index.ts, demo-host.ts, app-host.ts) import
// this file, because "cloudflare:workers" exists only in the Workers runtime. The class ships one release before the
// routes use it, because Cloudflare cannot roll a Worker back across a class change: the release that switches orders to
// it can then be rolled back to the one before.
// The guest's live connection (owner, Dec 20 and 22): a guest page that sent an order may keep one WebSocket open here
// (routes/pager-ready.ts), accepted with the Hibernation API, so a waiting connection costs nothing while the object sleeps. The object
// sends what the status route would answer, on connecting and after each change staff make; the one thing it reads from the page is
// "got <order id>" (the guest has their order). The page's "ping" is answered by the runtime without waking the object, and its time says whether the page is really there: a locked
// iPhone's connection stays open for a while with nobody looking at it.
// Friends in a group order wait here for their stamp, over connections of their own (order-book-friend-sockets.ts).
// A booked order's reminders wake the object too (order-book-reminders.ts), before the nightly run or after it.
// Orders nobody confirmed for 5 minutes wake it too, to tell the owner on Telegram (order-book-waiting-alert.ts).
// An order that rang no phone is also held here, and a staff screen that connects is caught up on the orders still waiting,
// over their own connections (order-book-unrung.ts).
import { DurableObject } from "cloudflare:workers";
import type { D1Database } from "@cloudflare/workers-types";
import type { Env } from "./env";
import { migrateOrderBook, nextNightlyRun, OrderBook, type OrderBookApi, type OrderSql } from "./domain/order-book";
import { guestStatus } from "./domain/loyalty-win";
import { guardRetentionMs } from "./domain/pager-order-guard";
import { fullRunAt, keepFullRun, anyBooked } from "./domain/order-book-later";
import { HELD_FOR_MS } from "./domain/order-held";
import { remindStaff } from "./order-book-reminders";
import { FriendPhones, isFriendSocket } from "./order-book-friend-sockets";
import { answerCall, callEnv, isCall, signInOf, type AppFetch } from "./order-book-staff-calls";
import { isStaffSocket, UnrungOrders, type StaffRole, type StaffSocket } from "./order-book-unrung";
import { WaitingAlert } from "./order-book-waiting-alert";

type ObjectEnv = { DB: D1Database } & Partial<Env>;
const NIGHTLY_RETRY_MS = 3_600_000;
/** Live connections one order keeps: a second tab or a reconnect is fine; an older one closes for a newer one. */
const LIVE_MAX = 3;
/** A page pings every 75 seconds while it is on screen (site/order-ready.js), so one silent for longer is not being looked at. */
const PAGE_OPEN_MS = 95_000;
/** "got" messages one connection may send: a page has at most a few orders. */
const SAID_MAX = 5;
type LiveGuest = { pageId: string; orderId: string; device: string | null; at: number; said?: number };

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
  /** The Worker's own app, for the staff's taps over their connection; set by index.ts, which exports this class. */
  static app: AppFetch | null = null;
  private readonly sql: OrderSql;
  private book: OrderBook | null = null;
  private alarmSet = false;
  /** Whether any order is booked for later, read once: any other order's change then costs no statement for it. Null: read it again. */
  private booking: boolean | null = null;
  private readonly unrung: UnrungOrders;
  private readonly friends: FriendPhones;
  private readonly waiting: WaitingAlert;

  constructor(ctx: DurableObjectState, env: ObjectEnv) {
    super(ctx, env);
    this.sql = storageSql(ctx.storage.sql);
    this.unrung = new UnrungOrders(ctx, this.sql);
    this.friends = new FriendPhones(ctx, this.sql);
    this.waiting = new WaitingAlert(ctx, this.sql, env);
    void ctx.blockConcurrencyWhile(async () => { await migrateOrderBook(this.sql); });
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
  }

  /** Opens an order's live connection. routes/pager-ready.ts checked and limited the request, and names the page, the order (as the
   * WebSocket protocol, which must be answered) and the phone. A staff app's connection ("/staff") comes from
   * routes/order-live-staff.ts. */
  override async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url), query = url.searchParams;
    if (url.pathname === "/staff") {
      const page = query.get("page"), role = query.get("role");
      if (request.headers.get("Upgrade") !== "websocket" || !page || (role !== "cashier" && role !== "owner")) return new Response(null, { status: 400 });
      const book = await this.of(page), now = Date.now();
      this.booking ??= await anyBooked(this.sql, page, now);
      const booked = this.booking ? await book.booked(now, true) : null;
      const signIn = OrderBookObject.app && signInOf(request.headers);
      const phone = { ids: [query.get("lock"), query.get("device")].filter((id): id is string => Boolean(id)), tables: query.get("tables") };
      return this.unrung.connect(role satisfies StaffRole, query.get("cashierPhone") === "1", signIn ? { pageId: page, signIn } : null, booked, phone, query.get("c") === "1");
    }
    if (url.pathname === "/friend") {
      const page = query.get("page");
      if (request.headers.get("Upgrade") !== "websocket" || !page) return new Response(null, { status: 400 });
      await this.of(page);
      return this.friends.connect(page, (request.headers.get("Sec-WebSocket-Protocol") ?? "").split(",").map((code) => code.trim()).filter(Boolean));
    }
    const pageId = query.get("page") ?? "", orderId = request.headers.get("Sec-WebSocket-Protocol") ?? "", device = query.get("device");
    if (request.headers.get("Upgrade") !== "websocket" || !pageId || !orderId) return new Response(null, { status: 400 });
    const view = await (await this.of(pageId)).guestView(orderId, device);
    if (!view) return new Response(null, { status: 404 });
    const open = this.ctx.getWebSockets(orderId);
    for (const old of open.slice(0, Math.max(0, open.length - LIVE_MAX + 1))) this.close(old, 4000);
    const pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1], [orderId]);
    pair[1].serializeAttachment({ pageId, orderId, device, at: Date.now() } satisfies LiveGuest);
    pair[1].send(JSON.stringify(guestStatus(view)));
    return new Response(null, { status: 101, webSocket: pair[0], headers: { "Sec-WebSocket-Protocol": orderId } });
  }

  /** Sends the order's status to its live connections: one row read each, and nothing at all when no page is connected. */
  private async tell(book: OrderBook, orderId: string): Promise<void> {
    for (const socket of this.ctx.getWebSockets(orderId)) {
      const view = await book.guestView(orderId, (socket.deserializeAttachment() as LiveGuest).device);
      try { if (view) socket.send(JSON.stringify(guestStatus(view))); } catch { /* it just closed: the page connects again or checks */ }
    }
  }

  /** Whether a page of this order was on a guest's screen in the last minute and a half. */
  private seen(orderId: string, now = Date.now()): boolean {
    return this.ctx.getWebSockets(orderId).some((socket) => now - Math.max((socket.deserializeAttachment() as LiveGuest).at,
      this.ctx.getWebSocketAutoResponseTimestamp(socket)?.getTime() ?? 0) < PAGE_OPEN_MS);
  }

  private close(socket: WebSocket, code: number): void { try { socket.close(code); } catch { /* already closed */ } }
  /** "got <order id>", the one thing a page says (site/order-ready.js), answered as the POST route answers. The phone is the one the
   * connection was opened from (none: only a scanned order can be taken, order-book-made.ts received), so a page may say it over
   * any of its connections.
   * Anyone else is told nothing: staff read it when they open their list, and the phone's other tabs hear it on the phone. */
  override async webSocketMessage(socket: WebSocket, message: string | ArrayBuffer): Promise<void> {
    if (isStaffSocket(socket.deserializeAttachment())) return await this.called(socket, message) ? undefined : this.unrung.said(socket, message);
    // a friend's phone only listens (its "ping" never reaches this)
    if (isFriendSocket(socket.deserializeAttachment())) return this.close(socket, 1008);
    const guest = socket.deserializeAttachment() as LiveGuest, said = (guest.said ?? 0) + 1;
    const orderId = typeof message === "string" ? /^got ([0-9a-f-]{36})$/.exec(message)?.[1] : undefined;
    if (!orderId || said > SAID_MAX) return this.close(socket, 1008);
    socket.serializeAttachment({ ...guest, said } satisfies LiveGuest);
    const answer = await this.received(guest.pageId, orderId, guest.device ?? "");
    try { socket.send(JSON.stringify(answer)); } catch { /* it just closed: the page says it again by request */ }
  }
  /** A staff tap in place of a request (order-book-staff-calls.ts). False: the message is not one this connection may send. */
  private async called(socket: WebSocket, message: string | ArrayBuffer): Promise<boolean> {
    const { staff, pageId, signIn } = socket.deserializeAttachment() as StaffSocket, app = OrderBookObject.app;
    if (!isCall(message) || !app || !pageId || !signIn) return false;
    await this.of(pageId);
    const env = callEnv(this.env as Env, signIn, pageId, this), context = { waitUntil: (work: Promise<unknown>) => this.ctx.waitUntil(work), passThroughOnException: () => undefined };
    return answerCall(socket, message, { pageId, role: staff, signIn }, async (request) => app(request, env, context as unknown as ExecutionContext));
  }
  override async webSocketClose(socket: WebSocket): Promise<void> { this.close(socket, 1000); }
  override async webSocketError(socket: WebSocket): Promise<void> { this.close(socket, 1011); }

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
    if (result.ok && args[0].ring) await this.unrung.ring(args[0].ring, result);
    await this.wake(book);
    if (result.ok && args[0].later) await this.remindAt(book, result.orderId, args[0].later.remind);
    else if (result.ok) await this.waiting.came(book);
    if (!result.ok && result.reason === "known" && args[0].orderId && await this.unrung.has(args[0].orderId)) return { ...result, unrung: true };
    return result;
  }
  /** A booked order came: the alarm comes no later than its reminder, and the staff's open screens hear of it. */
  private async remindAt(book: OrderBook, orderId: string, at: number): Promise<void> {
    const alarm = await this.ctx.storage.getAlarm();
    this.booking = true;
    if (alarm === null || at < alarm) {
      if (alarm !== null && await fullRunAt(this.sql) === null) await keepFullRun(this.sql, alarm);
      await this.ctx.storage.setAlarm(at);
    }
    await this.laterChanged(book, orderId);
  }
  /** An order changed: the staff's open screens hear where it stands, when it is a booked one. Nothing is read while none is open. */
  private async laterChanged(book: OrderBook, orderId: string): Promise<void> {
    if (!this.unrung.staffOpen || !(this.booking ??= await anyBooked(this.sql, book.pageId, Date.now()))) return;
    const step = await book.bookedStep(orderId);
    if (step) this.unrung.later(step);
  }
  async booked(pageId: string, ...args: Parameters<OrderBookApi["booked"]>) { return (await this.of(pageId)).booked(...args); }
  async start(pageId: string, ...args: Parameters<OrderBookApi["start"]>) {
    const book = await this.of(pageId);
    const result = await book.start(...args);
    if (!result.ok || result.already) return result;
    await this.unrung.answered(args[0]);
    await this.tell(book, args[0]);
    await this.laterChanged(book, args[0]);
    return result;
  }
  /** Holds the content of an order that rang no phone (domain/order-held.ts); the alarm comes no later than its 24 hours. */
  async hold(pageId: string, orderId: string, content: string): Promise<boolean> {
    const book = await this.of(pageId), now = Date.now();
    if (!await this.unrung.add(orderId, content, now)) return false;
    await this.wake(book);
    const alarm = await this.ctx.storage.getAlarm(), full = await fullRunAt(this.sql), expiry = now + HELD_FOR_MS;
    // the full run drops the content, also when an earlier alarm comes before it
    if (full !== null && full > expiry) await keepFullRun(this.sql, expiry);
    if (alarm === null || alarm > expiry) await this.ctx.storage.setAlarm(expiry);
    return true;
  }
  async takeScanned(pageId: string, ...args: Parameters<OrderBookApi["takeScanned"]>) {
    const book = await this.of(pageId);
    const result = await book.takeScanned(...args);
    if (result === "taken" && args[0].ring) await this.unrung.ring(args[0].ring, args[0]);
    if (result === "taken") { await this.wake(book); await this.waiting.came(book); }
    return result;
  }
  async release(pageId: string, ...args: Parameters<OrderBookApi["release"]>) {
    await (await this.of(pageId)).release(...args);
    // the order "never happened", so it is not held either
    await this.unrung.answered(args[0]);
    if (this.booking && this.unrung.staffOpen) this.unrung.later({ id: args[0], now: Date.now(), gone: true });
  }
  async sentBy(pageId: string, ...args: Parameters<OrderBookApi["sentBy"]>) {
    const sent = await (await this.of(pageId)).sentBy(...args);
    return sent && await this.unrung.has(args[0]) ? "unrung" as const : sent;
  }
  async mark(pageId: string, ...args: Parameters<OrderBookApi["mark"]>) {
    const book = await this.of(pageId);
    const result = await book.mark(...args);
    if (result.ok) await this.unrung.answered(args[0]);
    if (result.ok && !("already" in result)) { await this.tell(book, args[0]); await this.laterChanged(book, args[0]); }
    return result;
  }
  async state(pageId: string, ...args: Parameters<OrderBookApi["state"]>) { return (await this.of(pageId)).state(...args); }
  async cancel(pageId: string, ...args: Parameters<OrderBookApi["cancel"]>) {
    const book = await this.of(pageId);
    const result = await book.cancel(...args);
    if ("cancelled" in result) { await this.unrung.answered(args[0], true); await this.laterChanged(book, args[0]); }
    return result;
  }
  async claimByPhone(pageId: string, ...args: Parameters<OrderBookApi["claimByPhone"]>) { return (await this.of(pageId)).claimByPhone(...args); }
  async takeClaim(pageId: string, ...args: Parameters<OrderBookApi["takeClaim"]>) { return (await this.of(pageId)).takeClaim(...args); }
  async confirm(pageId: string, ...args: Parameters<OrderBookApi["confirm"]>) {
    const book = await this.of(pageId);
    const result = await book.confirm(...args);
    if (result.mark.ok) await this.unrung.answered(args[0]);
    if (result.mark.ok && !("already" in result.mark)) { await this.tell(book, args[0]); await this.laterChanged(book, args[0]); }
    return result;
  }
  async ready(pageId: string, ...args: Parameters<OrderBookApi["ready"]>) {
    const book = await this.of(pageId);
    const result = await book.ready(...args);
    if (!result.ok) return result;
    const open = this.seen(args[0]);
    if (!result.already) { await this.tell(book, args[0]); await this.laterChanged(book, args[0]); }
    return { ...result, open };
  }
  /** The guest's "I got it", by request or over their connection. The first time it is stored, the staff's open screens hear it. */
  async received(pageId: string, ...[orderId, device, now = Date.now()]: Parameters<OrderBookApi["received"]>) {
    return (await this.of(pageId)).received(orderId, device, now, () => this.unrung.picked(orderId, now));
  }
  async marks(pageId: string, ...args: Parameters<OrderBookApi["marks"]>) { return (await this.of(pageId)).marks(...args); }
  async staffView(pageId: string, ...args: Parameters<OrderBookApi["staffView"]>) { return (await this.of(pageId)).staffView(...args); }
  async savePush(pageId: string, ...args: Parameters<OrderBookApi["savePush"]>) { return (await this.of(pageId)).savePush(...args); }
  async staffCancel(pageId: string, ...args: Parameters<OrderBookApi["staffCancel"]>) {
    const book = await this.of(pageId);
    const result = await book.staffCancel(...args);
    if (result.ok) { await this.tell(book, args[0]); await this.laterChanged(book, args[0]); }
    return result;
  }
  async stampRemoved(pageId: string, ...args: Parameters<OrderBookApi["stampRemoved"]>) {
    const book = await this.of(pageId);
    await book.stampRemoved(...args);
    await this.tell(book, args[0]);
  }
  async gift(pageId: string, ...args: Parameters<OrderBookApi["gift"]>) { return (await this.of(pageId)).gift(...args); }
  async settleGift(pageId: string, ...args: Parameters<OrderBookApi["settleGift"]>) {
    const book = await this.of(pageId);
    const written = await book.settleGift(...args);
    if (written) { await this.tell(book, args[0]); await this.giftChanged(book, args[0]); }
    return written;
  }
  async counterOrder(pageId: string, ...args: Parameters<OrderBookApi["counterOrder"]>) { return (await this.of(pageId)).counterOrder(...args); }
  async putGift(pageId: string, ...args: Parameters<OrderBookApi["putGift"]>) {
    const book = await this.of(pageId);
    const done = await book.putGift(...args);
    if (done) { await this.tell(book, args[0]); await this.giftChanged(book, args[0]); }
    return done;
  }
  async readAsk(pageId: string, ...args: Parameters<OrderBookApi["readAsk"]>) { return (await this.of(pageId)).readAsk(...args); }
  async staffGift(pageId: string, ...args: Parameters<OrderBookApi["staffGift"]>) { return (await this.of(pageId)).staffGift(...args); }
  /** A cashier's request for a gift changed: the guest's page hears it, and the staff's open screens. */
  async swapAsk(pageId: string, ...args: Parameters<OrderBookApi["swapAsk"]>) {
    const book = await this.of(pageId);
    const done = await book.swapAsk(...args);
    if (done) { await this.tell(book, args[0]); await this.giftChanged(book, args[0]); }
    return done;
  }
  /** One row read, and none while no staff screen is open. */
  private async giftChanged(book: OrderBook, orderId: string): Promise<void> {
    if (this.unrung.staffOpen) this.unrung.gift(orderId, await book.staffGift(orderId));
  }
  async guestView(pageId: string, ...args: Parameters<OrderBookApi["guestView"]>) { return (await this.of(pageId)).guestView(...args); }
  async history(pageId: string) { return (await this.of(pageId)).history(); }
  async lines(pageId: string, ...args: Parameters<OrderBookApi["lines"]>) { return (await this.of(pageId)).lines(...args); }
  async dropClaim(pageId: string, ...args: Parameters<OrderBookApi["dropClaim"]>) {
    const book = await this.of(pageId);
    await book.dropClaim(...args);
    await this.tell(book, args[0]);
  }
  async closeGroup(pageId: string, ...args: Parameters<OrderBookApi["closeGroup"]>) { return (await this.of(pageId)).closeGroup(...args); }
  async handBack(pageId: string, ...args: Parameters<OrderBookApi["handBack"]>) { return (await this.of(pageId)).handBack(...args); }
  async keepStamped(pageId: string, ...args: Parameters<OrderBookApi["keepStamped"]>) { return (await this.of(pageId)).keepStamped(...args); }
  async finishStamp(pageId: string, ...args: Parameters<OrderBookApi["finishStamp"]>) {
    const book = await this.of(pageId);
    await book.finishStamp(...args);
    await this.unrung.answered(args[0]);
    await this.tell(book, args[0]);
  }
  async takeGroup(pageId: string, ...args: Parameters<OrderBookApi["takeGroup"]>) { return (await this.of(pageId)).takeGroup(...args); }
  async putBackGroup(pageId: string, ...args: Parameters<OrderBookApi["putBackGroup"]>) { return (await this.of(pageId)).putBackGroup(...args); }
  async friendsStamped(pageId: string, ...args: Parameters<OrderBookApi["friendsStamped"]>) {
    await (await this.of(pageId)).friendsStamped(...args);
    this.friends.tell(args[1]);
  }

  /** The nightly run: the past days to D1, then the rows past retention go. A failed D1 write removes nothing and the object
   * tries again in an hour (the runtime's own retries stop after six, which would leave names and numbers here). The alarm
   * may also come for a held order's 24 hours; its content goes first, and the nightly work is safe to repeat. */
  async alarm(): Promise<void> {
    const pageId = (await this.sql.all<{ value: string }>("SELECT value FROM order_book_meta WHERE name='page'"))[0]?.value;
    if (!pageId) return;
    const book = await this.of(pageId);
    const now = Date.now();
    this.alarmSet = false;
    const reminders = await book.takeReminders(now);
    if (reminders.length) {
      for (const { id } of reminders) {
        const step = await book.bookedStep(id, now);
        if (step) this.unrung.later(step, true);
      }
      // after the next alarm is set: a push service that is slow or down never costs the page its next reminder
      this.ctx.waitUntil(remindStaff(this.env, pageId, reminders));
    }
    await this.waiting.run(book, now);
    // a reminder's alarm, or one for waiting orders, with the nightly run still ahead
    const full = await fullRunAt(this.sql);
    if (full !== null && now < full) {
      await this.ctx.storage.setAlarm(Math.min(full, await this.sooner(book)));
      this.alarmSet = true;
      return;
    }
    if (full !== null) await keepFullRun(this.sql, null);
    this.booking = null;
    await this.unrung.expire(now);
    try {
      await book.nightly(this.env.DB, now);
    } catch (error) {
      // the name only: an error's message can quote the values of a row
      console.error(JSON.stringify({ code: "order_nightly_failed", error: error instanceof Error ? error.name : "unknown" }));
      await this.nextAlarm(book, Math.min(now + NIGHTLY_RETRY_MS, await this.unrung.nextExpiry() ?? Infinity));
      this.alarmSet = true;
      return;
    }
    await book.prune(now - guardRetentionMs);
    const nightly = await book.hasRows() ? nextNightlyRun(now, await book.timeZone()) : null, expiry = await this.unrung.nextExpiry();
    if (nightly === null && expiry === null) return;
    await this.nextAlarm(book, Math.min(nightly ?? Infinity, expiry ?? Infinity));
    this.alarmSet = true;
  }
  /** The next alarm that is not a full run: a reminder, or orders that will have waited too long. */
  private async sooner(book: OrderBook): Promise<number> {
    return Math.min(await book.nextReminder() ?? Infinity, await this.waiting.next() ?? Infinity);
  }
  /** Sets the alarm for the next full run, or for what comes before it. An order that came during the run may have kept a time. */
  private async nextAlarm(book: OrderBook, full: number): Promise<void> {
    const sooner = await this.sooner(book);
    await keepFullRun(this.sql, sooner < full ? full : null);
    await this.ctx.storage.setAlarm(Math.min(full, sooner));
  }
}

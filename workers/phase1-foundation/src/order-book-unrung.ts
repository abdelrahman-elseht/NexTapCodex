// Owns the order book object's side of an order on the staff's screens (docs/specs/ui-refactor/UNRUNG_ORDERS.md): ringing the
// open ones as it comes (domain/staff-ring.ts), catching up one that connects later (domain/order-catch-up.ts), the held
// content of one that rang no phone (domain/order-held.ts) and the staff's live connections. They are tagged apart from guests' (tagged by order id), so neither
// is counted or told as the other. routes/order-live-staff.ts checked who is connecting. Hibernation API: a waiting connection
// costs nothing, and the app's "ping" is answered by the runtime (order-book-object.ts).
import { anyHeld, closeHeld, dropContent, expireHeld, holdOrder, isHeld, nextExpiry, openHeld, type HeldOrder } from "./domain/order-held";
import type { StaffGift } from "./domain/order-book-ask";
import type { BookedList, BookedStep } from "./domain/order-book-later";
import type { OrderSql } from "./domain/order-book-schema";
import { orderContents, settledAmong, waitingOrders, type CaughtUp } from "./domain/order-catch-up";
import { formatPagerPayload } from "./domain/pager-push";
import { RING_KEPT_MS, ringsScreen, type ScreenPhone, type StaffRing } from "./domain/staff-ring";
import type { StaffSignIn } from "./order-book-staff-calls";

export type StaffRole = "cashier" | "owner";
/** `signIn`: the connection may carry its staff's taps too (order-book-staff-calls.ts). */
export type StaffSocket = { staff: StaffRole; at: number; pageId?: string; signIn?: StaffSignIn; phone?: ScreenPhone };
const STAFF_TAG = "staff";
/** Staff connections one page keeps; the oldest closes for a newer one. */
export const STAFF_MAX = 10;
/** New content is sent only on a connection opened this recently; an older one is closed with REAUTHORIZE, and opening again
 * passes the sign-in and page checks again (a phone signed out since then gets nothing). */
export const STAFF_FRESH_MS = 60_000;
export const REAUTHORIZE = 4001;
/** Waiting orders one connection is named, the newest ones. */
export const NAMED_MAX = 200;
/** Recent orders rung as a screen that catches up connects; it asks for any others, as for every order it does not hold. */
const RUNG_AT_ONCE = 10;
/** Orders one "want" asks for, so a long list reaches a phone in small parts; and ids one "check" asks about. */
const WANT_MAX = 10;
const CHECK_MAX = 100;
const ID = "[0-9a-f-]{36}";
const SAVED = new RegExp(`^saved (${ID})$`);
const ASKED = new RegExp(`^(want|check)((?: ${ID}){1,${CHECK_MAX}})$`);
const NO_PHONE: ScreenPhone = { ids: [], tables: null };

export const isStaffSocket = (attachment: unknown): attachment is StaffSocket => typeof attachment === "object" && attachment !== null && "staff" in attachment;
const close = (socket: WebSocket, code: number) => { try { socket.close(code); } catch { /* already closed */ } };
const send = (socket: WebSocket, message: unknown) => { try { socket.send(JSON.stringify(message)); } catch { /* it just closed: the app connects again */ } };
const ageOf = (held: { at: number }, now: number) => Math.max(0, now - Number(held.at));
const orderMessage = (held: HeldOrder, now: number) => ({ type: "order", id: held.id, age: ageOf(held, now), order: JSON.parse(held.content!) as unknown });
const ringMessage = (id: string, order: unknown) => ({ type: "ring", id, order });

export class UnrungOrders {
  /** Whether any order is held, read once; a normal order then costs no statement here. Null: read it again. */
  private any: boolean | null = null;
  constructor(private readonly ctx: DurableObjectState, private readonly sql: OrderSql) {}

  private sockets(): WebSocket[] { return this.ctx.getWebSockets(STAFF_TAG); }

  /** `??=` after the await: an order held while this was being read stays counted. */
  private async anyWaiting(): Promise<boolean> {
    if (this.any !== null) return this.any;
    const found = await anyHeld(this.sql);
    return this.any ??= found;
  }

  async has(orderId: string): Promise<boolean> {
    return await this.anyWaiting() && isHeld(this.sql, orderId);
  }

  /** A new order, its row already written: each open screen whose phone the push rings gets it now. A connection too old to be
   * sent content signs in again (REAUTHORIZE) and is caught up then. Nothing is awaited, so a screen that connects meanwhile is
   * either listed here or reads the row. Never fails the order. */
  async ring(ring: StaffRing, order: { orderId: string; flagged?: boolean; repeat?: boolean }, now = Date.now()): Promise<void> {
    try {
      const sockets = this.sockets();
      if (!sockets.length) return;
      const { message, ...rule } = ring;
      const content = JSON.parse(new TextDecoder().decode(formatPagerPayload({ ...message, orderId: order.orderId,
        ...(order.flagged ? { flagged: true } : {}), ...(order.repeat ? { repeat: true } : {}) }))) as unknown;
      for (const socket of sockets) {
        const screen = socket.deserializeAttachment() as StaffSocket;
        if (!ringsScreen(rule, screen.phone ?? NO_PHONE)) continue;
        if (now - screen.at <= STAFF_FRESH_MS) send(socket, ringMessage(order.orderId, content));
        else close(socket, REAUTHORIZE);
      }
    } catch (error) { console.warn("staff_ring_failed", error instanceof Error ? error.name : "unknown"); }
  }

  /** A staff app's connection: it is told which unrung orders are unanswered, then sent those whose content is still here, and
   * the orders that just rang. `catchUp`: an app that asks for what it lacks (`want`) is also named every order still waiting
   * for this screen and not sent here; an older app is sent every order of the last 5 minutes, as before. */
  async connect(role: StaffRole, cashierPhone: boolean, calls: { pageId: string; signIn: StaffSignIn } | null = null, booked: BookedList | null = null,
    phone: ScreenPhone = NO_PHONE, catchUp = false, now = Date.now()): Promise<Response> {
    const open = this.sockets();
    for (const old of open.slice(0, Math.max(0, open.length - STAFF_MAX + 1))) close(old, 4000);
    const pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1], [STAFF_TAG]);
    pair[1].serializeAttachment({ staff: role, at: now, phone, ...calls } satisfies StaffSocket);
    const held = await openHeld(this.sql, now);
    const waiting = await waitingOrders(this.sql, now);
    const recent = waiting.filter((one) => now - one.at < RING_KEPT_MS && ringsScreen(one.rule, phone));
    const rung = catchUp ? recent.slice(-RUNG_AT_ONCE) : recent;
    let named: Array<{ id: string; age: number }> | null = null;
    if (catchUp) {
      // a held order goes to every screen; one whose content is still here is sent below
      const saved = new Set(held.filter((one) => one.content === null).map((one) => one.id));
      const sent = new Set([...rung.map((one) => one.id), ...held.filter((one) => one.content !== null).map((one) => one.id)]);
      named = waiting.filter((one) => !sent.has(one.id) && (saved.has(one.id) || ringsScreen(one.rule, phone))).slice(-NAMED_MAX)
        .map((one) => ({ id: one.id, age: ageOf(one, now) }));
    }
    send(pair[1], { type: "hello", cashierPhone, ...(booked ? { later: true } : {}), ...(calls ? { calls: true } : {}), open: held.map((order) => ({ id: order.id, age: ageOf(order, now) })),
      ...(named ? { waiting: named } : {}) });
    // the booked orders to start on within a day: this connection was just checked, so it may have them, and the app asks nothing
    if (booked) send(pair[1], { type: "booked", ...booked });
    for (const order of held) if (order.content !== null) send(pair[1], orderMessage(order, now));
    if (rung.length) for (const one of await orderContents(this.sql, rung.map((order) => order.id), now)) send(pair[1], ringMessage(one.id, one.order));
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  async add(orderId: string, content: string, now = Date.now()): Promise<boolean> {
    if (!await holdOrder(this.sql, orderId, content, now)) return false;
    this.any = true;
    for (const socket of this.sockets()) {
      if (now - (socket.deserializeAttachment() as StaffSocket).at > STAFF_FRESH_MS) close(socket, REAUTHORIZE);
      else send(socket, orderMessage({ id: orderId, at: now, content }, now));
    }
    return true;
  }

  /** The order was confirmed, ignored, stamped or cancelled: held content goes, and every open screen drops it, however long
   * after it came. The id only, so a connection of any age hears it.
   * `cancelled`: the customer cancelled it, which a cashier phone that has it shows as their cancel notification would. */
  async answered(orderId: string, cancelled = false): Promise<void> {
    if (await this.anyWaiting() && await closeHeld(this.sql, orderId)) this.any = null;
    this.gone(orderId, cancelled);
  }

  private gone(id: string, cancelled = false): void {
    for (const socket of this.sockets()) send(socket, { type: "answered", id, ...(cancelled ? { cancelled: true } : {}) });
  }

  /** What a staff app says: a cashier phone "saved <id>" (the owner opening an order changes nothing here, so a cashier phone
   * that connects later still gets it); "want <id> …", orders this connection was named that the phone does not hold; and
   * "check <id> …", orders it still shows as new. Content goes only on a connection that just passed the sign-in checks. */
  async said(socket: WebSocket, message: string | ArrayBuffer, now = Date.now()): Promise<void> {
    const { staff, at, phone = NO_PHONE } = socket.deserializeAttachment() as StaffSocket;
    const text = typeof message === "string" ? message : "";
    const saved = staff === "cashier" ? SAVED.exec(text) : null;
    if (saved) return dropContent(this.sql, saved[1]!);
    const asked = ASKED.exec(text), ids = asked ? asked[2]!.trim().split(" ") : [];
    if (asked?.[1] === "check") return send(socket, { type: "settled", ...await settledAmong(this.sql, ids) });
    if (!asked || ids.length > WANT_MAX) return close(socket, 1008);
    if (now - at > STAFF_FRESH_MS) return close(socket, REAUTHORIZE);
    const held = new Set((await openHeld(this.sql, now)).map((one) => one.id));
    const orders: CaughtUp[] = (await orderContents(this.sql, ids, now)).filter((one) => held.has(one.id) || ringsScreen(one.rule, phone));
    // also when none still waits: the app asks for its next ones once this comes
    send(socket, { type: "missed", orders: orders.map((one) => ({ id: one.id, age: ageOf(one, now), order: one.order })) });
  }

  /** A booked order came or changed (domain/order-book-later.ts), or it is time to start on it (`remind`): where it stands, no content. */
  later(step: BookedStep, remind = false): void { for (const socket of this.sockets()) send(socket, { type: "later", ...step, ...(remind ? { remind: true } : {}) }); }
  /** The guest said "I got it" at `at`: each open screen marks the order, if it has it. The id and how long ago only, so a
   * connection of any age hears it, as `later` and `gone`. ("got" is taken: it answers a staff tap, order-book-staff-calls.ts.) */
  picked(id: string, at: number, now = Date.now()): void { for (const socket of this.sockets()) send(socket, { type: "picked", id, age: ageOf({ at }, now) }); }
  /** A gift on the order, or a request for one, changed (domain/order-book-ask.ts): each open screen shows the new total and how
   * the request stands. No guest data, so a connection of any age hears it, as `picked`. */
  gift(id: string, now: StaffGift): void { for (const socket of this.sockets()) send(socket, { type: "gift", id, ...now }); }
  get staffOpen(): boolean { return this.sockets().length > 0; }

  async expire(now: number): Promise<void> {
    for (const id of await expireHeld(this.sql, now)) this.gone(id);
    this.any = null;
  }
  nextExpiry(): Promise<number | null> { return nextExpiry(this.sql); }
}

// Owns the order book object's side of an order on the staff's screens (docs/specs/ui-refactor/UNRUNG_ORDERS.md): ringing the
// open ones as it comes (domain/staff-ring.ts), the held content of one that rang no phone (domain/order-held.ts) and the
// staff's live connections. They are tagged apart from guests' (tagged by order id), so neither
// is counted or told as the other. routes/order-live-staff.ts checked who is connecting. Hibernation API: a waiting connection
// costs nothing, and the app's "ping" is answered by the runtime (order-book-object.ts).
import { anyHeld, closeHeld, dropContent, expireHeld, holdOrder, isHeld, nextExpiry, openHeld, type HeldOrder } from "./domain/order-held";
import type { StaffGift } from "./domain/order-book-ask";
import type { BookedList, BookedStep } from "./domain/order-book-later";
import type { OrderSql } from "./domain/order-book-schema";
import { formatPagerPayload } from "./domain/pager-push";
import { anyRing, closeRing, expireRings, keepRing, recentRings, ringsScreen, type ScreenPhone, type StaffRing } from "./domain/staff-ring";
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
/** A screen told to sign in again is back within this; an order that comes meanwhile is kept for it. */
const BACK_WITHIN_MS = 30_000;
const NO_PHONE: ScreenPhone = { ids: [], tables: null };

export const isStaffSocket = (attachment: unknown): attachment is StaffSocket => typeof attachment === "object" && attachment !== null && "staff" in attachment;
const close = (socket: WebSocket, code: number) => { try { socket.close(code); } catch { /* already closed */ } };
const send = (socket: WebSocket, message: unknown) => { try { socket.send(JSON.stringify(message)); } catch { /* it just closed: the app connects again */ } };
const ageOf = (held: { at: number }, now: number) => Math.max(0, now - Number(held.at));
const orderMessage = (held: HeldOrder, now: number) => ({ type: "order", id: held.id, age: ageOf(held, now), order: JSON.parse(held.content!) as unknown });
const ringMessage = (id: string, content: string) => ({ type: "ring", id, order: JSON.parse(content) as unknown });

export class UnrungOrders {
  /** Whether any order is held, read once; a normal order then costs no statement here. Null: read it again. */
  private any: boolean | null = null;
  /** The same for the orders kept for a ring. */
  private rang: boolean | null = null;
  private expected = 0;
  constructor(private readonly ctx: DurableObjectState, private readonly sql: OrderSql) {}

  private sockets(): WebSocket[] { return this.ctx.getWebSockets(STAFF_TAG); }

  async has(orderId: string): Promise<boolean> {
    return (this.any ??= await anyHeld(this.sql)) && isHeld(this.sql, orderId);
  }

  /** A new order: each open screen whose phone the push rings gets it now. A connection too old to be sent content signs in
   * again (REAUTHORIZE) and gets it then. With no staff screen open nothing is read or written. Never fails the order. */
  async ring(ring: StaffRing, order: { orderId: string; flagged?: boolean; repeat?: boolean }, now = Date.now()): Promise<void> {
    try {
      const sockets = this.sockets();
      if (!sockets.length && now >= this.expected) return;
      const { message, ...rule } = ring;
      const content = new TextDecoder().decode(formatPagerPayload({ ...message, orderId: order.orderId,
        ...(order.flagged ? { flagged: true } : {}), ...(order.repeat ? { repeat: true } : {}) }));
      await keepRing(this.sql, { id: order.orderId, rule, content }, now);
      this.rang = true;
      for (const socket of sockets) {
        const screen = socket.deserializeAttachment() as StaffSocket;
        if (!ringsScreen(rule, screen.phone ?? NO_PHONE)) continue;
        if (now - screen.at <= STAFF_FRESH_MS) send(socket, ringMessage(order.orderId, content));
        else { this.expected = now + BACK_WITHIN_MS; close(socket, REAUTHORIZE); }
      }
    } catch (error) { console.warn("staff_ring_failed", error instanceof Error ? error.name : "unknown"); }
  }

  /** A staff app's connection: it is told which unrung orders are unanswered, then sent those whose content is still here, and
   * the orders that just rang. */
  async connect(role: StaffRole, cashierPhone: boolean, calls: { pageId: string; signIn: StaffSignIn } | null = null, booked: BookedList | null = null,
    phone: ScreenPhone = NO_PHONE, now = Date.now()): Promise<Response> {
    const open = this.sockets();
    for (const old of open.slice(0, Math.max(0, open.length - STAFF_MAX + 1))) close(old, 4000);
    const pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1], [STAFF_TAG]);
    pair[1].serializeAttachment({ staff: role, at: now, phone, ...calls } satisfies StaffSocket);
    const held = await openHeld(this.sql, now);
    send(pair[1], { type: "hello", cashierPhone, ...(booked ? { later: true } : {}), ...(calls ? { calls: true } : {}), open: held.map((order) => ({ id: order.id, age: ageOf(order, now) })) });
    // the booked orders to start on within a day: this connection was just checked, so it may have them, and the app asks nothing
    if (booked) send(pair[1], { type: "booked", ...booked });
    for (const order of held) if (order.content !== null) send(pair[1], orderMessage(order, now));
    this.rang ??= await anyRing(this.sql);
    if (this.rang) for (const kept of await recentRings(this.sql, now)) if (ringsScreen(kept.rule, phone)) send(pair[1], ringMessage(kept.id, kept.content));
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

  /** The order was confirmed, ignored, stamped or cancelled: its content goes and the staff's screens drop it.
   * `cancelled`: the customer cancelled it, which a cashier phone that has it shows as their cancel notification would. */
  async answered(orderId: string, cancelled = false): Promise<void> {
    const held = (this.any ??= await anyHeld(this.sql)) && await closeHeld(this.sql, orderId);
    const rang = (this.rang ??= await anyRing(this.sql)) && await closeRing(this.sql, orderId);
    if (held) this.any = null;
    if (rang) this.rang = null;
    if (held || rang) this.gone(orderId, cancelled);
  }

  private gone(id: string, cancelled = false): void {
    for (const socket of this.sockets()) send(socket, { type: "answered", id, ...(cancelled ? { cancelled: true } : {}) });
  }

  /** The one thing a staff app says: a cashier phone "saved <id>". The owner opening an order changes nothing here, so a
   * cashier phone that connects later still gets it. */
  async said(socket: WebSocket, message: string | ArrayBuffer): Promise<void> {
    const { staff } = socket.deserializeAttachment() as StaffSocket;
    const said = typeof message === "string" && staff === "cashier" ? /^saved ([0-9a-f-]{36})$/.exec(message) : null;
    if (!said) return close(socket, 1008);
    await dropContent(this.sql, said[1]!);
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
    await expireRings(this.sql, now);
    for (const id of await expireHeld(this.sql, now)) this.gone(id);
    this.any = null;
    this.rang = null;
  }
  nextExpiry(): Promise<number | null> { return nextExpiry(this.sql); }
}

// Owns the order book object's side of an order that rang no phone (docs/specs/ui-refactor/UNRUNG_ORDERS.md): the held content
// (domain/order-held.ts) and the staff's live connections. They are tagged apart from guests' (tagged by order id), so neither
// is counted or told as the other. routes/order-live-staff.ts checked who is connecting. Hibernation API: a waiting connection
// costs nothing, and the app's "ping" is answered by the runtime (order-book-object.ts).
import { anyHeld, closeHeld, dropContent, expireHeld, holdOrder, isHeld, nextExpiry, openHeld, type HeldOrder } from "./domain/order-held";
import type { BookedList, BookedStep } from "./domain/order-book-later";
import type { OrderSql } from "./domain/order-book-schema";
import type { StaffSignIn } from "./order-book-staff-calls";

export type StaffRole = "cashier" | "owner";
/** `signIn`: the connection may carry its staff's taps too (order-book-staff-calls.ts). */
export type StaffSocket = { staff: StaffRole; at: number; pageId?: string; signIn?: StaffSignIn };
const STAFF_TAG = "staff";
/** Staff connections one page keeps; the oldest closes for a newer one. */
export const STAFF_MAX = 10;
/** New content is sent only on a connection opened this recently; an older one is closed with REAUTHORIZE, and opening again
 * passes the sign-in and page checks again (a phone signed out since then gets nothing). */
export const STAFF_FRESH_MS = 60_000;
export const REAUTHORIZE = 4001;

export const isStaffSocket = (attachment: unknown): attachment is StaffSocket => typeof attachment === "object" && attachment !== null && "staff" in attachment;
const close = (socket: WebSocket, code: number) => { try { socket.close(code); } catch { /* already closed */ } };
const send = (socket: WebSocket, message: unknown) => { try { socket.send(JSON.stringify(message)); } catch { /* it just closed: the app connects again */ } };
const ageOf = (held: { at: number }, now: number) => Math.max(0, now - Number(held.at));
const orderMessage = (held: HeldOrder, now: number) => ({ type: "order", id: held.id, age: ageOf(held, now), order: JSON.parse(held.content!) as unknown });

export class UnrungOrders {
  /** Whether any order is held, read once; a normal order then costs no statement here. Null: read it again. */
  private any: boolean | null = null;
  constructor(private readonly ctx: DurableObjectState, private readonly sql: OrderSql) {}

  private sockets(): WebSocket[] { return this.ctx.getWebSockets(STAFF_TAG); }

  async has(orderId: string): Promise<boolean> {
    return (this.any ??= await anyHeld(this.sql)) && isHeld(this.sql, orderId);
  }

  /** A staff app's connection: it is told which unrung orders are unanswered, then sent those whose content is still here. */
  async connect(role: StaffRole, cashierPhone: boolean, calls: { pageId: string; signIn: StaffSignIn } | null = null, booked: BookedList | null = null, now = Date.now()): Promise<Response> {
    const open = this.sockets();
    for (const old of open.slice(0, Math.max(0, open.length - STAFF_MAX + 1))) close(old, 4000);
    const pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1], [STAFF_TAG]);
    pair[1].serializeAttachment({ staff: role, at: now, ...calls } satisfies StaffSocket);
    const held = await openHeld(this.sql, now);
    send(pair[1], { type: "hello", cashierPhone, ...(booked ? { later: true } : {}), ...(calls ? { calls: true } : {}), open: held.map((order) => ({ id: order.id, age: ageOf(order, now) })) });
    // the booked orders to start on within a day: this connection was just checked, so it may have them, and the app asks nothing
    if (booked) send(pair[1], { type: "booked", ...booked });
    for (const order of held) if (order.content !== null) send(pair[1], orderMessage(order, now));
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
    if (!(this.any ??= await anyHeld(this.sql)) || !await closeHeld(this.sql, orderId)) return;
    this.any = null;
    this.gone(orderId, cancelled);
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
  get staffOpen(): boolean { return this.sockets().length > 0; }

  async expire(now: number): Promise<void> {
    for (const id of await expireHeld(this.sql, now)) this.gone(id);
    this.any = null;
  }
  nextExpiry(): Promise<number | null> { return nextExpiry(this.sql); }
}

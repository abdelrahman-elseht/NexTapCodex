// Owns the live connections of friends in a group order (routes/pager-friend.ts), for the order book's Durable Object
// (order-book-object.ts). A friend's phone showed its code to the phone that orders and waits here for the news of its stamp.
// Accepted with the Hibernation API, so a waiting phone costs nothing while the object sleeps; its "ping" is answered by the
// runtime. Tagged apart from an order's own connections, so they never count as the page of the guest who ordered.
import { friendStamped, MAX_FRIEND_CODES, type StampedFriend } from "./domain/order-book-friends";
import type { OrderSql } from "./domain/order-book-schema";

const TAG = "friends";
const tagOf = (code: string) => `friend:${code}`;
/** Friends' phones one page keeps at once, and phones for one code (a second tab, a reconnect). */
export const FRIENDS_MAX = 200;
const SAME_CODE_MAX = 2;
type FriendSocket = { friend: true };

export const isFriendSocket = (attachment: unknown): attachment is FriendSocket => typeof attachment === "object" && attachment !== null && "friend" in attachment;

export class FriendPhones {
  constructor(private readonly ctx: DurableObjectState, private readonly sql: OrderSql) {}

  /** Opens a phone's connection for the codes it showed. One whose stamp already landed hears it at once. */
  async connect(pageId: string, codes: string[]): Promise<Response> {
    const known = codes.slice(0, MAX_FRIEND_CODES);
    if (!known[0]) return new Response(null, { status: 400 });
    if (this.ctx.getWebSockets(TAG).length >= FRIENDS_MAX) return new Response(null, { status: 503 });
    const landed = await friendStamped(this.sql, pageId, known, Date.now());
    for (const code of known) {
      const open = this.ctx.getWebSockets(tagOf(code));
      for (const old of open.slice(0, Math.max(0, open.length - SAME_CODE_MAX + 1))) this.end(old, 4000);
    }
    const pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1], [TAG, ...known.map(tagOf)]);
    pair[1].serializeAttachment({ friend: true } satisfies FriendSocket);
    if (landed) this.say(pair[1], landed);
    // a browser that names protocols needs one of them back
    return new Response(null, { status: 101, webSocket: pair[0], headers: { "Sec-WebSocket-Protocol": known[0] } });
  }

  /** Tells the phones that showed these codes, whose stamps were just written. */
  tell(friends: StampedFriend[]): void {
    for (const { code, news } of friends) for (const socket of this.ctx.getWebSockets(tagOf(code))) this.say(socket, news);
  }

  /** The one thing a friend's phone hears; then there is nothing left to wait for. */
  private say(socket: WebSocket, news: string): void {
    try { socket.send(news); } catch { /* it just closed: it asks again when the friend comes back */ }
    this.end(socket, 1000);
  }
  private end(socket: WebSocket, code: number): void { try { socket.close(code); } catch { /* already closed */ } }
}

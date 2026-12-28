// Owns what a page's order book knows of the friends in a group order whose stamps landed: the id of the code each showed
// (public/profile-assets/site/group-cart.js) with the news for the phone that showed it (loyalty-friend-news.ts: its card's count,
// a full card's one-time code and a view-only token; no number and no name), kept on the order's own row for a phone that comes back
// after the stamp. The stamps themselves are domain/loyalty-guest.ts, the phones' connections order-book-friend-sockets.ts. Statements
// over the page's order book for domain/order-book.ts.
import type { OrderSql } from "./order-book-schema";

/** A friend's code id: the phone's random id for codes (8 hex) and the code's own time in ms. Fits a WebSocket protocol name. */
export const FRIEND_CODE = /^[0-9a-f]{8}[0-9]{13}$/;
/** What only that phone has, which its random id is the start of the SHA-256 of (group-cart.js): 16 bytes in hex. */
export const FRIEND_PROOF = /^[0-9a-f]{32}$/;
/** Whether these codes are of the phone that sends this proof. A phone that only scanned one has its id, not what it was made from. */
export async function madeBy(proof: string, codes: string[]): Promise<boolean> {
  const own = Uint8Array.from(proof.match(/../g) ?? [], (pair) => Number.parseInt(pair, 16));
  const id = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", own)).slice(0, 4), (byte) => byte.toString(16).padStart(2, "0")).join("");
  return codes.every((code) => code.startsWith(id));
}
/** The ids a phone may wait for at once: the last codes it showed. */
export const MAX_FRIEND_CODES = 3;
/** A phone waits an hour from the moment it showed a code, and the order comes after that; the minutes are for its clock. */
const FRIEND_WAIT_MS = 70 * 60_000;

/** A friend whose stamp landed: the code they showed and what its phone is told, one line of JSON. */
export type StampedFriend = { code: string; news: string };

/** The friends' stamps were written: adds a line for each to the order (one row). A cancelled order keeps none. */
export async function friendsStamped(sql: OrderSql, pageId: string, orderId: string, friends: StampedFriend[]): Promise<void> {
  if (!friends.length) return;
  await sql.run(`UPDATE order_book SET friends_stamped=COALESCE(friends_stamped||char(10),'')||? WHERE id=? AND page_id=? AND guest_cancelled=0 AND staff_cancelled_at IS NULL`,
    friends.map(({ code, news }) => `${code} ${news}`).join("\n"), orderId, pageId);
}

/** The news of the newest stamp one of these codes had in the last hour or so; null for none. Reads that window by the rows' time-ordered key. */
export async function friendStamped(sql: OrderSql, pageId: string, codes: string[], now: number): Promise<string | null> {
  const rows = await sql.all<{ told: string }>("SELECT friends_stamped AS told FROM order_book WHERE k>=? AND page_id=? AND friends_stamped IS NOT NULL ORDER BY k", (now - FRIEND_WAIT_MS) * 1000, pageId);
  const line = rows.flatMap((row) => row.told.split("\n")).filter((one) => codes.includes(one.slice(0, one.indexOf(" ")))).at(-1);
  return line ? line.slice(line.indexOf(" ") + 1) : null;
}

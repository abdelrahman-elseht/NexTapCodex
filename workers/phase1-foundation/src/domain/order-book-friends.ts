// Owns what a page's order book knows of the friends in a group order whose stamps landed: the ids of the codes they showed
// (public/profile-assets/site/group-cart.js), kept on the order's own row for a phone that comes back after the stamp. An id says
// only "a stamp was given for this code": no number, name, count or card. The stamps themselves are domain/loyalty-guest.ts, the
// phones' connections order-book-friend-sockets.ts. Statements over the page's order book for domain/order-book.ts.
import type { OrderSql } from "./order-book-schema";

/** A friend's code id: the phone's random id for codes (8 hex) and the code's own time in ms. Fits a WebSocket protocol name. */
export const FRIEND_CODE = /^[0-9a-f]{8}[0-9]{13}$/;
/** The ids a phone may wait for at once: the last codes it showed. */
export const MAX_FRIEND_CODES = 3;
/** A phone waits an hour from the moment it showed a code, and the order comes after that; the minutes are for its clock. */
const FRIEND_WAIT_MS = 70 * 60_000;

/** The friends' stamps were written: adds their code ids to the order (one row). A cancelled order keeps none. */
export async function friendsStamped(sql: OrderSql, pageId: string, orderId: string, codes: string[]): Promise<void> {
  if (!codes.length) return;
  await sql.run(`UPDATE order_book SET friends_stamped=COALESCE(friends_stamped||',','')||? WHERE id=? AND page_id=? AND guest_cancelled=0 AND staff_cancelled_at IS NULL`,
    codes.join(","), orderId, pageId);
}

/** Whether one of these codes had its stamp in the last hour or so. Reads that window by the rows' time-ordered key. */
export async function friendStamped(sql: OrderSql, pageId: string, codes: string[], now: number): Promise<boolean> {
  const rows = await sql.all<{ codes: string }>("SELECT friends_stamped AS codes FROM order_book WHERE k>=? AND page_id=? AND friends_stamped IS NOT NULL", (now - FRIEND_WAIT_MS) * 1000, pageId);
  return rows.some((row) => row.codes.split(",").some((code) => codes.includes(code)));
}

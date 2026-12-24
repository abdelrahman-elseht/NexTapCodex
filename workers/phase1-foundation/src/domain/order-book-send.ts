// Owns whether a waiting order's alert may go out again, and what an order whose tries disagree ends as: statements over the
// page's order book for domain/order-book.ts. No column of its own: on a row still 'waiting', which nothing else reads them on,
// closed_by counts the later rings of the order and closed_at is when one of those later rings was accepted. The first try's
// success writes nothing (a normal order costs no extra write); a first try that fails removes its row, and a row that is still
// there afterwards has been taken by another try or answered by staff.
import type { OrderSql } from "./order-book-schema";
import { KEPT_MS } from "./order-book-waiting";

/** Who may make a waiting order ring again: the phone that sent it, its address (a phone whose cookie never arrived), or
 * staff, whose scan carries the order itself. An order a waiter scanned in has no sending phone on its row: its guest is
 * whoever holds the order id, as for "I got it" (order-book-made.ts). */
export type Sender = { device: string } | { address: string } | "staff";
/** How often one order rings after its first try, ever, so one order id cannot ring phones without end. */
export const RINGS_AGAIN_MAX = 6;
/** What this id is to a sender: 'none' (no such order), 'other' (someone else's), 'waiting' (theirs, nobody answered it) or
 * 'answered' (theirs). */
export type Known = "none" | "other" | "waiting" | "answered";

const columnOf = (by: Exclude<Sender, "staff">) => "device" in by ? ["device_key", by.device] as const : ["ip_key", by.address] as const;

export async function known(sql: OrderSql, pageId: string, orderId: string, by: Exclude<Sender, "staff">): Promise<Known> {
  const [column, key] = columnOf(by);
  const row = (await sql.all<{ state: string; mine: number | null; scanned: number | null }>(
    `SELECT state,(${column}=?) AS mine,scanned FROM order_book WHERE id=? AND page_id=? AND state<>'blocked'`, key, orderId, pageId))[0];
  if (!row) return "none";
  if (Number(row.mine) !== 1 && Number(row.scanned) !== 1) return "other";
  return row.state === "waiting" ? "waiting" : "answered";
}

/** What the later request brings for the order's own row, so the row matches what staff are shown: the order's loyalty claim
 * (the guest may have added their number), its priced total and group guests. What a request lacks stays as it was. */
export type Brought = { claim?: { key: string; last3: string; firstName: string | null } | null; stampTotalMinor?: number | null; groupMembers?: string | null;
  /** The later request's sealed order (domain/order-content.ts), kept in place of the first one's while the order is young enough. */
  contents?: string | null; now?: number };

/** Takes one of the order's later rings, in one write: the order's own time, or null when it does not ring again (answered or
 * closed, someone else's, or rung as often as it may). */
export async function ringAgain(sql: OrderSql, pageId: string, orderId: string, by: Sender, brought: Brought = {}): Promise<{ at: number } | null> {
  const [only, key] = by === "staff" ? ["", []] as const : [` AND (${columnOf(by)[0]}=? OR scanned=1)`, [columnOf(by)[1]]] as const;
  const set: Array<[string, string | number]> = [
    ...(brought.claim ? [["claim_key", brought.claim.key], ["claim_last3", brought.claim.last3]] as Array<[string, string]> : []),
    ...(brought.claim?.firstName ? [["claim_first_name", brought.claim.firstName]] as Array<[string, string]> : []),
    ...(brought.stampTotalMinor != null ? [["stamp_total_minor", brought.stampTotalMinor]] as Array<[string, number]> : []),
    ...(brought.groupMembers ? [["group_members", brought.groupMembers]] as Array<[string, string]> : [])];
  // the two digits in front are the first ring's flags (domain/order-book-waiting.ts storedContents)
  const kept = brought.contents ? ",contents=CASE WHEN created_at>? THEN COALESCE(substr(contents,1,2),'00')||? END" : "";
  const row = (await sql.all<{ at: number }>(`UPDATE order_book SET closed_by=CAST(COALESCE(closed_by,0) AS INTEGER)+1${set.map(([column]) => `,${column}=?`).join("")}${kept}
    WHERE id=? AND page_id=? AND state='waiting' AND CAST(COALESCE(closed_by,0) AS INTEGER)<${RINGS_AGAIN_MAX}${only} RETURNING created_at AS at`,
  ...set.map(([, value]) => value), ...(kept ? [(brought.now ?? Date.now()) - KEPT_MS, brought.contents] : []), orderId, pageId, ...key))[0];
  return row ? { at: Number(row.at) } : null;
}

/** A later ring was accepted: the first try, if it is still out and then fails, leaves the order. False: there is no order
 * any more (that first try removed it), so the caller writes it again. */
export async function taken(sql: OrderSql, pageId: string, orderId: string, now: number): Promise<boolean> {
  await sql.run("UPDATE order_book SET closed_at=? WHERE id=? AND page_id=? AND state='waiting' AND closed_at IS NULL", now, orderId, pageId);
  return (await sql.all("SELECT 1 AS x FROM order_book WHERE id=? AND page_id=?", orderId, pageId)).length > 0;
}

/** A try's ring reached no phone. The first try (`first`) removes its order, unless another try's ring was accepted or staff
 * answered it; a later one removes nothing. True: a phone has the order all the same, so this try's sender is told 'sent'. */
export async function missed(sql: OrderSql, pageId: string, orderId: string, first: boolean): Promise<boolean> {
  if (first && await sql.run("DELETE FROM order_book WHERE id=? AND page_id=? AND state='waiting' AND closed_at IS NULL AND claim_stamped_at IS NULL", orderId, pageId) > 0) return false;
  return (await sql.all("SELECT 1 AS x FROM order_book WHERE id=? AND page_id=? AND (state<>'waiting' OR closed_at IS NOT NULL OR claim_stamped_at IS NOT NULL)", orderId, pageId)).length > 0;
}

// Owns the guest order limits and spam flags (owner-approved 2026-12-12): one order per phone every few minutes and a
// cap on waiting orders per table, both per-business owner settings (domain/order-limits.ts: default 2 minutes and 3
// orders, migration 0036), and a flag on orders from a phone that staff ignored or that kept hitting the limits.
// Stores no order content (see migration 0023). The Worker's rate limiters (routes/pager.ts) still run first.
import type { D1Database } from "@cloudflare/workers-types";
import { orderLimitsOrDefault } from "./order-limits";
import { pruneOldest } from "./prune-oldest";

/** An order staff never marked done stops counting as waiting after this long (staff often answer from the notification). */
export const waitingWindowMs = 10 * 60_000;
/** Strikes count over the last day. */
export const flagWindowMs = 24 * 60 * 60_000;
/** One order staff ignored flags the phone's next orders. */
export const flagAfterIgnored = 1;
/** So do this many stopped attempts (each counted at most once a minute). */
export const flagAfterBlocked = 3;
/** And this many orders the guest cancelled in the last 30 minutes, from the phone (or, for a phone with no cookie yet,
 * from its address): a script that sends and cancels to get past the table's waiting limit (owner, Dec 13: flag, never
 * block). Guests share a café's Wi-Fi, so the address counts only for a phone without the cookie, as for ignored orders. */
export const flagAfterCancelled = 2;
/** The guest can cancel a waiting order for this long after sending it; later, staff may already have made it. */
export const guestCancelWindowMs = waitingWindowMs;
const blockedLogGapMs = 60_000;
/** A phone with no cookie yet (new, or a script that drops it) is flagged when its address had an order staff ignored, or
 * kept hitting the limits, this recently. Short, because guests share a cafe's Wi-Fi address. */
export const addressFlagWindowMs = 30 * 60_000;
/** Rows are kept this long, then the hourly cron removes them. */
export const guardRetentionMs = 2 * 24 * 60 * 60_000;

/** The same items again from the same table (or number) within this long reach staff as "Possible repeat" (flag, never block). */
export const repeatWindowMs = 10 * 60_000;

export type GuardResult =
  | { ok: true; orderId: string; flagged: boolean; repeat: boolean }
  | { ok: false; reason: "device" | "table"; retryAfterSeconds: number }
  // the guest's phone names its order (its idempotency key): an id already taken is the same order sent twice
  // (a double tap, a retry, or the waiter scanning the guest's order code), answered as already received
  | { ok: false; reason: "known" };

/** A table number as the guard counts it: "a3" and "A3" are the same table. */
export const tableKey = (tableNumber: string) => tableNumber.trim().toUpperCase().slice(0, 12);

/** 32 hex characters of SHA-256 over the page and the phone's id (the order route's cookie), so a phone's key differs on
 * every page. Without an id the IP stands in. */
export async function deviceKey(pageId: string, deviceId: string | undefined, ip: string): Promise<string> {
  const source = `${pageId}:${deviceId ? `d:${deviceId.toLowerCase()}` : `ip:${ip}`}`;
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(source)));
  return Array.from(digest.slice(0, 16), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** 32 hex of SHA-256 over the page and the guest's address: the address's strikes flag orders even when the phone cookie
 * was dropped (a script looks like a new phone on every order). The address itself is never stored. */
export async function addressKey(pageId: string, ip: string): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${pageId}:addr:${ip}`)));
  return Array.from(digest.slice(0, 16), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** 16 hex of SHA-256 over the page, the table (or the hashed number) and the ordered lines in order. No item names are kept. */
export async function repeatKey(pageId: string, table: string, lines: Array<{ name: string; quantity: number; options?: string[] | undefined }>): Promise<string> {
  const source = JSON.stringify([pageId, tableKey(table), lines.map((line) => [line.name.trim().toLowerCase(), line.quantity, line.options ?? []])]);
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(source)));
  return Array.from(digest.slice(0, 8), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

type Stats = { lastDevice: number | null; tableWaiting: number; oldestWaiting: number | null; ignored: number; blocked: number; repeats: number; known: number;
  addressIgnored: number; addressBlocked: number; cancelled: number; addressCancelled: number };

/** One D1 round trip: reads this phone's and this table's recent rows, then writes the order (or one 'blocked' row).
 * `limits` are the business's settings (the order route reads them with the page); missing or invalid values use the
 * defaults. A phone gap of 0 minutes lets a phone order again at once.
 * orderId: the id the guest's phone gave the order; the first copy of an id wins, a second writes nothing.
 * groupMembers: the group guests' stamp claims (domain/loyalty-guest.ts groupMembersJson), kept on the order's own row so
 * they add no written row (cost review 2026-12-14). */
export async function guardOrder(db: D1Database, input: { pageId: string; table: string; device: string; address?: string; newDevice?: boolean; repeatKey?: string; now?: number; newId?: () => string; orderId?: string;
  limits?: { tableWaitingMax?: unknown; phoneGapMinutes?: unknown } | null; groupMembers?: string | null }): Promise<GuardResult> {
  const now = input.now ?? Date.now();
  const newId = input.newId ?? (() => crypto.randomUUID());
  const orderId = input.orderId ?? newId();
  const table = tableKey(input.table);
  const { tableWaitingMax, phoneGapMinutes } = orderLimitsOrDefault(input.limits);
  const deviceGapMs = phoneGapMinutes * 60_000;
  // created_at > now matches no earlier order, so a 0 gap never holds the phone.
  const deviceSince = now - deviceGapMs;
  const waitingSince = now - waitingWindowMs;
  const flagSince = now - flagWindowMs;
  const { pageId, device } = input;
  const address = input.address ?? null;
  const [statsResult, insertResult] = await db.batch([
    db.prepare(`SELECT
        (SELECT MAX(created_at) FROM pager_order_guard WHERE page_id=?1 AND device_key=?2 AND state!='blocked' AND created_at>?3) AS lastDevice,
        (SELECT COUNT(*) FROM pager_order_guard WHERE page_id=?1 AND table_key=?4 AND state='waiting' AND created_at>?5) AS tableWaiting,
        (SELECT MIN(created_at) FROM pager_order_guard WHERE page_id=?1 AND table_key=?4 AND state='waiting' AND created_at>?5) AS oldestWaiting,
        (SELECT COUNT(*) FROM pager_order_guard WHERE page_id=?1 AND device_key=?2 AND state='ignored' AND created_at>?6) AS ignored,
        (SELECT COUNT(*) FROM pager_order_guard WHERE page_id=?1 AND device_key=?2 AND state='blocked' AND created_at>?6) AS blocked,
        (SELECT COUNT(*) FROM pager_order_guard WHERE page_id=?1 AND table_key=?4 AND repeat_key=?7 AND state!='blocked' AND created_at>?8) AS repeats,
        (SELECT COUNT(*) FROM pager_order_guard WHERE id=?9) AS known,
        (SELECT COUNT(*) FROM pager_order_guard WHERE page_id=?1 AND ip_key=?10 AND state='ignored' AND created_at>?11) AS addressIgnored,
        (SELECT COUNT(*) FROM pager_order_guard WHERE page_id=?1 AND ip_key=?10 AND state='blocked' AND created_at>?11) AS addressBlocked,
        (SELECT COUNT(*) FROM pager_order_guard WHERE page_id=?1 AND device_key=?2 AND state='done' AND guest_cancelled=1 AND created_at>?11) AS cancelled,
        (SELECT COUNT(*) FROM pager_order_guard WHERE page_id=?1 AND ip_key=?10 AND state='done' AND guest_cancelled=1 AND created_at>?11) AS addressCancelled`)
      .bind(pageId, device, deviceSince, table, waitingSince, flagSince, input.repeatKey ?? null, now - repeatWindowMs, orderId,
        input.newDevice ? address : null, now - addressFlagWindowMs),
    db.prepare(`INSERT INTO pager_order_guard (id,page_id,table_key,device_key,state,created_at,repeat_key,ip_key,group_members)
        SELECT ?1,?2,?3,?4,'waiting',?5,?9,?10,?11
        WHERE NOT EXISTS (SELECT 1 FROM pager_order_guard WHERE id=?1)
          AND NOT EXISTS (SELECT 1 FROM pager_order_guard WHERE page_id=?2 AND device_key=?4 AND state!='blocked' AND created_at>?6)
          AND (SELECT COUNT(*) FROM pager_order_guard WHERE page_id=?2 AND table_key=?3 AND state='waiting' AND created_at>?7) < ?8
        RETURNING id`)
      .bind(orderId, pageId, table, device, now, deviceSince, waitingSince, tableWaitingMax, input.repeatKey ?? null, address, input.groupMembers ?? null),
    // Only when the order was refused, and at most once a minute per phone, so a script hammering the page writes little.
    db.prepare(`INSERT INTO pager_order_guard (id,page_id,table_key,device_key,state,created_at,ip_key)
        SELECT ?1,?2,?3,?4,'blocked',?5,?8
        WHERE NOT EXISTS (SELECT 1 FROM pager_order_guard WHERE id=?6)
          AND NOT EXISTS (SELECT 1 FROM pager_order_guard WHERE page_id=?2 AND device_key=?4 AND state='blocked' AND created_at>?7)`)
      .bind(newId(), pageId, table, device, now, orderId, now - blockedLogGapMs, address),
  ]);
  const stats = (statsResult?.results?.[0] ?? {}) as Partial<Stats>;
  if (insertResult?.results?.length) {
    const flagged = Number(stats.ignored ?? 0) >= flagAfterIgnored || Number(stats.blocked ?? 0) >= flagAfterBlocked
      || Number(stats.addressIgnored ?? 0) >= flagAfterIgnored || Number(stats.addressBlocked ?? 0) >= flagAfterBlocked
      || Number(stats.cancelled ?? 0) >= flagAfterCancelled || Number(stats.addressCancelled ?? 0) >= flagAfterCancelled;
    return { ok: true, orderId, flagged, repeat: Number(stats.repeats ?? 0) > 0 };
  }
  if (Number(stats.known ?? 0) > 0) return { ok: false, reason: "known" };
  if (stats.lastDevice != null) {
    return { ok: false, reason: "device", retryAfterSeconds: Math.max(1, Math.ceil((Number(stats.lastDevice) + deviceGapMs - now) / 1000)) };
  }
  const oldest = stats.oldestWaiting != null ? Number(stats.oldestWaiting) : now;
  return { ok: false, reason: "table", retryAfterSeconds: Math.max(1, Math.ceil((oldest + waitingWindowMs - now) / 1000)) };
}

/** A guest's order brought in by staff: the waiter scanned the order code on the guest's phone (its own id, made by
 * that phone). No limits apply (staff chose to send it), but the first copy of an id still wins: 'already' when the order
 * already reached the restaurant (sent from the guest's phone, or scanned before), 'cancelled' when the guest cancelled
 * it, and then nothing is written. One D1 round trip (the read is one row by its key). */
export async function takeScannedOrder(db: D1Database, input: { pageId: string; table: string; device: string; orderId: string; now?: number }): Promise<"taken" | "already" | "cancelled"> {
  const [insert, read] = await db.batch([
    db.prepare(`INSERT INTO pager_order_guard (id,page_id,table_key,device_key,state,created_at)
      SELECT ?1,?2,?3,?4,'waiting',?5 WHERE NOT EXISTS (SELECT 1 FROM pager_order_guard WHERE id=?1) RETURNING id`)
      .bind(input.orderId, input.pageId, tableKey(input.table), input.device, input.now ?? Date.now()),
    db.prepare("SELECT guest_cancelled AS cancelled FROM pager_order_guard WHERE id=? AND page_id=?").bind(input.orderId, input.pageId),
  ]);
  if (insert?.results?.length) return "taken";
  return Number((read?.results?.[0] as { cancelled?: number } | undefined)?.cancelled) === 1 ? "cancelled" : "already";
}

/** The ring reached no phone: the order never happened, so it must not hold the guest's next try or the table's place. */
export async function releaseOrder(db: D1Database, pageId: string, orderId: string): Promise<void> {
  await db.prepare("DELETE FROM pager_order_guard WHERE id=? AND page_id=? AND state='waiting'").bind(orderId, pageId).run();
}

/** How an order was closed before this tap: who confirmed it (a cashier's name or a phone's label, empty when it had
 * none), or that the guest cancelled it because a waiter took it by hand. */
export type ClosedBefore = { by: string; guestCancelled: boolean };
export type MarkResult = { ok: true } | { ok: true; already: ClosedBefore } | { ok: false };

/** Staff confirmed an order ('done', which frees its table place and closes the guest's order) or marked it fake
 * ('ignored', which flags the phone). The first confirm wins: a later one changes nothing and answers who confirmed it
 * (or that the guest cancelled it). Ignore still works on a confirmed order, and Confirm on an ignored one.
 * { ok: false } when the order is not on this page or is too old to be kept. One D1 round trip. */
export async function markPagerOrder(db: D1Database, pageId: string, orderId: string, action: "done" | "ignore", by = ""): Promise<MarkResult> {
  if (action === "ignore") {
    const result = await db.prepare("UPDATE pager_order_guard SET state='ignored' WHERE id=? AND page_id=? AND state IN ('waiting','done','ignored') AND guest_cancelled=0")
      .bind(orderId, pageId).run();
    return (result.meta.changes ?? 0) > 0 ? { ok: true } : { ok: false };
  }
  const [update, read] = await db.batch([
    db.prepare("UPDATE pager_order_guard SET state='done',closed_by=? WHERE id=? AND page_id=? AND state IN ('waiting','ignored') RETURNING id")
      .bind(by.slice(0, 40), orderId, pageId),
    db.prepare("SELECT state,closed_by AS closedBy,guest_cancelled AS guestCancelled FROM pager_order_guard WHERE id=? AND page_id=?").bind(orderId, pageId),
  ]);
  if (update?.results?.length) return { ok: true };
  const row = read?.results?.[0] as { state?: string; closedBy?: string | null; guestCancelled?: number } | undefined;
  if (row?.state !== "done") return { ok: false };
  return { ok: true, already: { by: row.closedBy ?? "", guestCancelled: Number(row.guestCancelled) === 1 } };
}

/** What the guest's page shows for its order: 'waiting' until staff confirm it (an order staff marked fake still reads
 * 'waiting', so a spammer learns nothing), 'confirmed', or 'cancelled' after the guest cancelled it. null when the order
 * is not on this page or was pruned. One D1 read; the order id (a random UUID only the guest's phone and staff phones
 * know) is the guest's key. */
export async function guestOrderState(db: D1Database, slug: string, orderId: string): Promise<"waiting" | "confirmed" | "cancelled" | null> {
  const row = await db.prepare(`SELECT g.state,g.guest_cancelled AS guestCancelled FROM pager_order_guard g JOIN slug_registry s ON s.page_id=g.page_id
    WHERE s.slug=? AND g.id=?`).bind(slug, orderId).first<{ state: string; guestCancelled: number }>();
  if (!row || row.state === "blocked") return null;
  if (row.state !== "done") return "waiting";
  return Number(row.guestCancelled) === 1 ? "cancelled" : "confirmed";
}

/** The guest cancelled a waiting order (the Cancel button on its card): it closes ('done', so its table place frees) as
 * cancelled by the guest, within guestCancelWindowMs of sending it. In the same transaction its stamp claims not yet
 * stamped go (the order's, and its group guests' on the same row), so no stamp tap can stamp a cancelled order. Returns the page and the
 * table key for the staff notice, or null when the order is not waiting any more or is too old to cancel. One D1 round trip. */
export async function cancelGuestOrder(db: D1Database, slug: string, orderId: string, now = Date.now()): Promise<{ pageId: string; table: string } | null> {
  const cancelledHere = "EXISTS (SELECT 1 FROM pager_order_guard WHERE id=?1 AND guest_cancelled=1)";
  const [update] = await db.batch([
    db.prepare(`UPDATE pager_order_guard SET state='done',guest_cancelled=1,group_members=NULL
      WHERE id=?2 AND state='waiting' AND created_at>?3 AND page_id=(SELECT page_id FROM slug_registry WHERE slug=?1) RETURNING page_id AS pageId,table_key AS tableKey`)
      .bind(slug, orderId, now - guestCancelWindowMs),
    db.prepare(`DELETE FROM loyalty_order_claims WHERE order_id=?1 AND stamped_at IS NULL AND ${cancelledHere}`).bind(orderId),
  ]);
  const row = update?.results?.[0] as { pageId: string; tableKey: string } | undefined;
  return row ? { pageId: row.pageId, table: row.tableKey } : null;
}

/** Hourly cron: removes rows past retention until caught up, 2,000 a round and at most 20 rounds a run
 * (domain/prune-oldest.ts). Returns the rows deleted. */
export async function prunePagerOrderGuard(db: D1Database, now: Date, limit = 2000, maxRounds = 20): Promise<number> {
  return pruneOldest(db, "pager_order_guard", now.getTime() - guardRetentionMs, limit, maxRounds);
}

// Owns the guest order limits and spam flags (owner-approved 2026-12-12): one order per phone every 2 minutes, at most
// 3 waiting orders per table, and a flag on orders from a phone that staff ignored or that kept hitting the limits.
// Stores no order content (see migration 0023). The Worker's rate limiters (routes/pager.ts) still run first.
import type { D1Database } from "@cloudflare/workers-types";

/** A phone can send its next order this long after its last one. */
export const deviceGapMs = 2 * 60_000;
/** Orders a table can have waiting at once. */
export const tableWaitingMax = 3;
/** An order staff never marked done stops counting as waiting after this long (staff often answer from the notification). */
export const waitingWindowMs = 10 * 60_000;
/** Strikes count over the last day. */
export const flagWindowMs = 24 * 60 * 60_000;
/** One order staff ignored flags the phone's next orders. */
export const flagAfterIgnored = 1;
/** So do this many stopped attempts (each counted at most once a minute). */
export const flagAfterBlocked = 3;
const blockedLogGapMs = 60_000;
/** Rows are kept this long, then the hourly cron removes them. */
export const guardRetentionMs = 2 * 24 * 60 * 60_000;

export type GuardResult =
  | { ok: true; orderId: string; flagged: boolean }
  | { ok: false; reason: "device" | "table"; retryAfterSeconds: number };

/** A table number as the guard counts it: "a3" and "A3" are the same table. */
export const tableKey = (tableNumber: string) => tableNumber.trim().toUpperCase().slice(0, 12);

/** 32 hex characters of SHA-256 over the page and the phone's id (the order route's cookie), so a phone's key differs on
 * every page. Without an id the IP stands in. */
export async function deviceKey(pageId: string, deviceId: string | undefined, ip: string): Promise<string> {
  const source = `${pageId}:${deviceId ? `d:${deviceId.toLowerCase()}` : `ip:${ip}`}`;
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(source)));
  return Array.from(digest.slice(0, 16), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

type Stats = { lastDevice: number | null; tableWaiting: number; oldestWaiting: number | null; ignored: number; blocked: number };

/** One D1 round trip: reads this phone's and this table's recent rows, then writes the order (or one 'blocked' row). */
export async function guardOrder(db: D1Database, input: { pageId: string; table: string; device: string; now?: number; newId?: () => string }): Promise<GuardResult> {
  const now = input.now ?? Date.now();
  const newId = input.newId ?? (() => crypto.randomUUID());
  const orderId = newId();
  const table = tableKey(input.table);
  const deviceSince = now - deviceGapMs;
  const waitingSince = now - waitingWindowMs;
  const flagSince = now - flagWindowMs;
  const { pageId, device } = input;
  const [statsResult, insertResult] = await db.batch([
    db.prepare(`SELECT
        (SELECT MAX(created_at) FROM pager_order_guard WHERE page_id=?1 AND device_key=?2 AND state!='blocked' AND created_at>?3) AS lastDevice,
        (SELECT COUNT(*) FROM pager_order_guard WHERE page_id=?1 AND table_key=?4 AND state='waiting' AND created_at>?5) AS tableWaiting,
        (SELECT MIN(created_at) FROM pager_order_guard WHERE page_id=?1 AND table_key=?4 AND state='waiting' AND created_at>?5) AS oldestWaiting,
        (SELECT COUNT(*) FROM pager_order_guard WHERE page_id=?1 AND device_key=?2 AND state='ignored' AND created_at>?6) AS ignored,
        (SELECT COUNT(*) FROM pager_order_guard WHERE page_id=?1 AND device_key=?2 AND state='blocked' AND created_at>?6) AS blocked`)
      .bind(pageId, device, deviceSince, table, waitingSince, flagSince),
    db.prepare(`INSERT INTO pager_order_guard (id,page_id,table_key,device_key,state,created_at)
        SELECT ?1,?2,?3,?4,'waiting',?5
        WHERE NOT EXISTS (SELECT 1 FROM pager_order_guard WHERE page_id=?2 AND device_key=?4 AND state!='blocked' AND created_at>?6)
          AND (SELECT COUNT(*) FROM pager_order_guard WHERE page_id=?2 AND table_key=?3 AND state='waiting' AND created_at>?7) < ?8
        RETURNING id`)
      .bind(orderId, pageId, table, device, now, deviceSince, waitingSince, tableWaitingMax),
    // Only when the order was refused, and at most once a minute per phone, so a script hammering the page writes little.
    db.prepare(`INSERT INTO pager_order_guard (id,page_id,table_key,device_key,state,created_at)
        SELECT ?1,?2,?3,?4,'blocked',?5
        WHERE NOT EXISTS (SELECT 1 FROM pager_order_guard WHERE id=?6)
          AND NOT EXISTS (SELECT 1 FROM pager_order_guard WHERE page_id=?2 AND device_key=?4 AND state='blocked' AND created_at>?7)`)
      .bind(newId(), pageId, table, device, now, orderId, now - blockedLogGapMs),
  ]);
  const stats = (statsResult?.results?.[0] ?? {}) as Partial<Stats>;
  if (insertResult?.results?.length) {
    const flagged = Number(stats.ignored ?? 0) >= flagAfterIgnored || Number(stats.blocked ?? 0) >= flagAfterBlocked;
    return { ok: true, orderId, flagged };
  }
  if (stats.lastDevice != null) {
    return { ok: false, reason: "device", retryAfterSeconds: Math.max(1, Math.ceil((Number(stats.lastDevice) + deviceGapMs - now) / 1000)) };
  }
  const oldest = stats.oldestWaiting != null ? Number(stats.oldestWaiting) : now;
  return { ok: false, reason: "table", retryAfterSeconds: Math.max(1, Math.ceil((oldest + waitingWindowMs - now) / 1000)) };
}

/** The ring reached no phone: the order never happened, so it must not hold the guest's next try or the table's place. */
export async function releaseOrder(db: D1Database, pageId: string, orderId: string): Promise<void> {
  await db.prepare("DELETE FROM pager_order_guard WHERE id=? AND page_id=? AND state='waiting'").bind(orderId, pageId).run();
}

/** Staff finished an order ('done', which frees its table place) or marked it fake ('ignored', which flags the phone).
 * Either can be changed to the other. False when the order is not on this page or is too old to be kept. */
export async function markPagerOrder(db: D1Database, pageId: string, orderId: string, action: "done" | "ignore"): Promise<boolean> {
  const state = action === "ignore" ? "ignored" : "done";
  const result = await db.prepare("UPDATE pager_order_guard SET state=? WHERE id=? AND page_id=? AND state IN ('waiting','done','ignored')")
    .bind(state, orderId, pageId).run();
  return (result.meta.changes ?? 0) > 0;
}

/** Hourly cron: removes rows past retention, a bounded number per run. */
export async function prunePagerOrderGuard(db: D1Database, now: Date, limit = 2000): Promise<number> {
  const before = now.getTime() - guardRetentionMs;
  const result = await db.prepare("DELETE FROM pager_order_guard WHERE rowid IN (SELECT rowid FROM pager_order_guard WHERE created_at<? LIMIT ?)").bind(before, limit).run();
  return result.meta.changes ?? 0;
}

// Owns the guest order limits and spam flags (the rules, windows and keys; the rows and the checks that read them live in
// the page's order-check Durable Object, domain/order-book.ts) (owner-approved 2026-12-12): one order per phone every few minutes and a
// cap on waiting orders per table, both per-business owner settings (domain/order-limits.ts: default 2 minutes and 3
// orders, migration 0036), and a flag on orders from a phone that staff ignored or that kept hitting the limits.
// The checks read no order content; the order's own row also holds its record (domain/order-records.ts). The Worker's rate limiters (routes/pager.ts) still run first.
import type { D1Database } from "@cloudflare/workers-types";
import type { OrderGift } from "./order-book-gift";
import { rememberedPage, rememberPage } from "./order-page-memory";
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
  // unrung: that order rang no phone and is still unanswered (domain/order-held.ts)
  | { ok: false; reason: "known"; unrung?: boolean };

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

/** How an order was closed before this tap: who confirmed it (a cashier's name or a phone's label, empty when it had
 * none), or that the guest cancelled it because a waiter took it by hand. */
export type ClosedBefore = { by: string; guestCancelled: boolean; staffCancelled?: true };
/** `gift`: the loyalty gift the order uses, for whoever settles it (loyalty-gift-settle.ts). */
export type MarkResult = { ok: true; gift?: OrderGift } | { ok: true; already: ClosedBefore; gift?: OrderGift } | { ok: false };

/** The page a public slug names (the guest's status and cancel calls carry the slug), or null. One D1 read the first
 * time this Worker isolate finds it, none after (order-page-memory.ts). A guest whose order was accepted names it in a
 * signed cookie instead (routes/guest-page-cookie.ts). */
export async function pageOfSlug(db: D1Database, slug: string): Promise<string | null> {
  const known = rememberedPage(slug);
  if (known) return known;
  const pageId = (await db.prepare("SELECT page_id AS pageId FROM slug_registry WHERE slug=?").bind(slug).first<{ pageId: string }>())?.pageId ?? null;
  if (pageId) rememberPage(slug, pageId);
  return pageId;
}

/** The same page with its business's tier, in the same one D1 read: the friend's connection is part of group orders. */
export async function pagePlanOfSlug(db: D1Database, slug: string): Promise<{ pageId: string; planTier: string | null } | null> {
  return await db.prepare(`SELECT s.page_id AS pageId,b.plan_tier AS planTier FROM slug_registry s
    JOIN business_pages p ON p.id=s.page_id JOIN businesses b ON b.id=p.business_id WHERE s.slug=?`).bind(slug).first<{ pageId: string; planTier: string | null }>() ?? null;
}

/** Hourly cron: removes D1 rows of the release before the order-check Durable Object (domain/order-book.ts) past retention
 * until caught up, 2,000 a round and at most 20 rounds a run
 * (domain/prune-oldest.ts). Returns the rows deleted. */
export async function prunePagerOrderGuard(db: D1Database, now: Date, limit = 2000, maxRounds = 20): Promise<number> {
  return pruneOldest(db, "pager_order_guard", now.getTime() - guardRetentionMs, limit, maxRounds);
}

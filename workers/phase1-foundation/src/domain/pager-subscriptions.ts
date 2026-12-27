// Owns D1 persistence for branch page push subscriptions; excludes push delivery and credential handling.
import type { D1Database } from "@cloudflare/workers-types";
import { phonesForTier } from "./pager-push";
import { clipStoredTables } from "./pager-tables";
import { requireFeature } from "./entitlements";
import { DomainError } from "./errors";

// `tables` is the phone's waiter section as ranges ("1-5,8"); null means every table. See pager-tables.ts.
// `quiet` marks a phone that no order rings (sent only when true).
export type PagerSubscriptionSummary = { id: string; createdAt: string; label: string | null; tables: string | null; quiet?: true };

/** The page's phones, oldest first. `planTier` marks the ones the plan never rings, by the same rule sending uses. */
export async function listPagerSubscriptions(db: D1Database, pageId: string, planTier?: string | null): Promise<PagerSubscriptionSummary[]> {
  const rows = (await db.prepare(`SELECT s.id, s.created_at AS createdAt, s.label, s.tables, s.counter_lock_id AS counterLockId, l.revoked_at AS revokedAt
    FROM pager_push_subscriptions s LEFT JOIN counter_locks l ON l.id=s.counter_lock_id
    WHERE s.page_id=? ORDER BY s.created_at, s.id`).bind(pageId)
    .all<PagerSubscriptionSummary & { counterLockId: string | null; revokedAt: string | null }>()).results ?? [];
  // sendPager reads the phones in id order, which settles a tie between two connected at the same moment
  const ringing = new Set(phonesForTier(rows.filter((row) => !row.revokedAt).sort((a, b) => a.id < b.id ? -1 : 1)
    .map((row) => ({ ...row, planTier: planTier ?? null }))).map((row) => row.id));
  return rows.map(({ id, createdAt, label, tables }) => ({ id, createdAt, label, tables, ...(ringing.has(id) ? {} : { quiet: true as const }) }));
}

export async function pagerTableCount(db: D1Database, pageId: string): Promise<number | null> {
  const row = await db.prepare("SELECT table_count AS tableCount FROM page_pager_settings WHERE page_id=?").bind(pageId).first<{ tableCount: number }>();
  return row?.tableCount ?? null;
}

/** Counter mode on this page rings for delivery and pickup orders too (the default), or only for table orders. */
export async function counterRingsRemote(db: D1Database, pageId: string): Promise<boolean> {
  const row = await db.prepare("SELECT ring_remote AS ringRemote FROM page_counter_settings WHERE page_id=?").bind(pageId).first<{ ringRemote: number }>();
  return row ? row.ringRemote === 1 : true;
}

/** Saves the counter mode switch; the default (ring for every order) keeps no row. */
export async function setCounterRingsRemote(db: D1Database, pageId: string, ringRemote: boolean, now: string): Promise<void> {
  if (ringRemote) { await db.prepare("DELETE FROM page_counter_settings WHERE page_id=?").bind(pageId).run(); return; }
  await db.prepare(`INSERT INTO page_counter_settings (page_id, ring_remote, updated_at) VALUES (?,0,?)
    ON CONFLICT(page_id) DO UPDATE SET ring_remote=0, updated_at=excluded.updated_at`).bind(pageId, now).run();
}

/** Sets or clears the page's table count. Sections are clipped to the new count in the same batch; returns how many
 * phones changed. */
export async function setPagerTableCount(db: D1Database, pageId: string, tableCount: number | null, now: string): Promise<{ clipped: number }> {
  if (tableCount === null) {
    await db.prepare("DELETE FROM page_pager_settings WHERE page_id=?").bind(pageId).run();
    return { clipped: 0 };
  }
  const rows = (await db.prepare("SELECT id, tables FROM pager_push_subscriptions WHERE page_id=? AND tables IS NOT NULL")
    .bind(pageId).all<{ id: string; tables: string }>()).results ?? [];
  const changes = rows.map((row) => ({ id: row.id, tables: clipStoredTables(row.tables, tableCount), before: row.tables }))
    .filter((row) => row.tables !== row.before);
  await db.batch([
    db.prepare(`INSERT INTO page_pager_settings (page_id, table_count, updated_at) VALUES (?,?,?)
      ON CONFLICT(page_id) DO UPDATE SET table_count=excluded.table_count, updated_at=excluded.updated_at`).bind(pageId, tableCount, now),
    ...changes.map((row) => db.prepare("UPDATE pager_push_subscriptions SET tables=?, updated_at=? WHERE page_id=? AND id=?")
      .bind(row.tables, now, pageId, row.id)),
  ]);
  return { clipped: changes.length };
}

/** Names a phone and sets its section; returns false when the phone is not on this page. */
/** A phone's name and waiter section; `tables` undefined keeps its section as saved (the name alone, below tier 4). */
export async function updatePagerSubscription(db: D1Database, pageId: string, id: string, input: { label: string | null; tables?: string | null | undefined; now: string }): Promise<boolean> {
  const result = await (input.tables === undefined
    ? db.prepare("UPDATE pager_push_subscriptions SET label=?, updated_at=? WHERE page_id=? AND id=?").bind(input.label, input.now, pageId, id)
    : db.prepare("UPDATE pager_push_subscriptions SET label=?, tables=?, updated_at=? WHERE page_id=? AND id=?")
      .bind(input.label, input.tables, input.now, pageId, id)).run();
  return (result.meta?.changes ?? 0) > 0;
}

/** The browsers' own push services (Chrome, Edge, Firefox, Safari and the browsers built on them). A subscription must
 * point at one, so the Worker never sends its signed requests to any other address. `.test` (reserved, never a real
 * site) is for local tests. */
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /^android\.googleapis\.com$/, /(^|\.)push\.services\.mozilla\.com$/, /(^|\.)notify\.windows\.com$/,
  /(^|\.)push\.apple\.com$/, /\.test$/];
export function pushEndpointAllowed(endpoint: string): boolean {
  try {
    const url = new URL(endpoint);
    return url.protocol === "https:" && !url.username && !url.password && !url.port && PUSH_HOSTS.some((host) => host.test(url.hostname));
  } catch {
    return false;
  }
}

/** More phones than any branch has staff: a new one past this is refused (an existing one is still renewed). */
export const MAX_PAGE_SUBSCRIPTIONS = 100;

export async function upsertPagerSubscription(db: D1Database, input: {
  pageId: string; endpoint: string; p256dh: string; auth: string; now: string;
  /** The business's tier, when the owner app connects the phone: below tier 4 a page rings one phone only (staff extras). */
  planTier?: string | null;
}): Promise<{ id: string; created: boolean }> {
  if (!pushEndpointAllowed(input.endpoint)) throw new DomainError("push_endpoint_not_allowed", 422);
  const existing = await db.prepare("SELECT id FROM pager_push_subscriptions WHERE page_id=? AND endpoint=?")
    .bind(input.pageId, input.endpoint).first<{ id: string }>();
  if (!existing) {
    const count = await db.prepare("SELECT COUNT(*) AS n FROM pager_push_subscriptions WHERE page_id=?").bind(input.pageId).first<{ n: number }>();
    if ((count?.n ?? 0) >= MAX_PAGE_SUBSCRIPTIONS) throw new DomainError("too_many_pager_phones", 409);
    if (input.planTier !== undefined && (count?.n ?? 0) >= 1) requireFeature(input.planTier, "staffExtras");
  }
  const candidateId = existing?.id ?? crypto.randomUUID();
  // RETURNING reports the stored row's id, so a concurrent insert of the same endpoint never returns an unsaved id.
  const stored = await db.prepare(`INSERT INTO pager_push_subscriptions (id,page_id,endpoint,p256dh,auth,created_at,updated_at)
    VALUES (?,?,?,?,?,?,?) ON CONFLICT(page_id,endpoint) DO UPDATE SET p256dh=excluded.p256dh,
    auth=excluded.auth,updated_at=excluded.updated_at RETURNING id`).bind(candidateId, input.pageId, input.endpoint,
    input.p256dh, input.auth, input.now, input.now).first<{ id: string }>();
  const id = stored?.id ?? candidateId;
  return { id, created: !existing && id === candidateId };
}

export async function deletePagerSubscription(db: D1Database, pageId: string, id: string): Promise<void> {
  await pagerSubscriptionDelete(db, pageId, id).run();
}

/** The delete as a statement, for a batch (domain/staff-plan-keep.ts). */
export function pagerSubscriptionDelete(db: D1Database, pageId: string, id: string) {
  return db.prepare("DELETE FROM pager_push_subscriptions WHERE page_id=? AND id=?").bind(pageId, id);
}

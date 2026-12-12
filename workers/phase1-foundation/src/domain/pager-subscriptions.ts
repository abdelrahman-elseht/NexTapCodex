// Owns D1 persistence for branch page push subscriptions; excludes push delivery and credential handling.
import type { D1Database } from "@cloudflare/workers-types";
import { clipStoredTables } from "./pager-tables";

// `tables` is the phone's waiter section as ranges ("1-5,8"); null means every table. See pager-tables.ts.
export type PagerSubscriptionSummary = { id: string; createdAt: string; label: string | null; tables: string | null };

export async function listPagerSubscriptions(db: D1Database, pageId: string): Promise<PagerSubscriptionSummary[]> {
  const rows = await db.prepare(`SELECT id, created_at AS createdAt, label, tables FROM pager_push_subscriptions
    WHERE page_id=? ORDER BY created_at, id`).bind(pageId).all<PagerSubscriptionSummary>();
  return rows.results ?? [];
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
export async function updatePagerSubscription(db: D1Database, pageId: string, id: string, input: { label: string | null; tables: string | null; now: string }): Promise<boolean> {
  const result = await db.prepare("UPDATE pager_push_subscriptions SET label=?, tables=?, updated_at=? WHERE page_id=? AND id=?")
    .bind(input.label, input.tables, input.now, pageId, id).run();
  return (result.meta?.changes ?? 0) > 0;
}

export async function upsertPagerSubscription(db: D1Database, input: {
  pageId: string; endpoint: string; p256dh: string; auth: string; now: string;
}): Promise<{ id: string; created: boolean }> {
  const existing = await db.prepare("SELECT id FROM pager_push_subscriptions WHERE page_id=? AND endpoint=?")
    .bind(input.pageId, input.endpoint).first<{ id: string }>();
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
  await db.prepare("DELETE FROM pager_push_subscriptions WHERE page_id=? AND id=?").bind(pageId, id).run();
}

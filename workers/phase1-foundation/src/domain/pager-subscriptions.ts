// Owns D1 persistence for branch page push subscriptions; excludes push delivery and credential handling.
import type { D1Database } from "@cloudflare/workers-types";

export type PagerSubscriptionSummary = { id: string; createdAt: string };

export async function listPagerSubscriptions(db: D1Database, pageId: string): Promise<PagerSubscriptionSummary[]> {
  const rows = await db.prepare(`SELECT id, created_at AS createdAt FROM pager_push_subscriptions
    WHERE page_id=? ORDER BY id`).bind(pageId).all<PagerSubscriptionSummary>();
  return rows.results ?? [];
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

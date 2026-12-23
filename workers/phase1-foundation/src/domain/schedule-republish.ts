// Owns the page republishes the owner did not ask for by name: after cancelling a live schedule (so the page drops it at
// once), after publishing weekly hours, "Sold out today", and the callers of republishLivePage. A page the owner never
// published is left offline by all of them.
import { DomainError } from "./errors";
import { publishPage, type PublicationResult } from "./publication";

type PublicationEnv = Parameters<typeof publishPage>[0];

/** Whether cancelling the schedule must republish: it is running, or it waits for a later start while the page still
 *  shows its earlier version. Read before cancelling, so the route can check publish rights. */
export async function isScheduleLive(db: PublicationEnv["DB"], scope: { pageId: string; id: string }): Promise<boolean> {
  const row = await db.prepare(`SELECT s.state, s.published_json, EXISTS (SELECT 1 FROM business_pages p
      JOIN page_publications pp ON pp.id = p.published_publication_id, json_each(pp.snapshot_json, '$.scheduleEffects') e
      WHERE p.id = s.page_id AND json_extract(e.value, '$.id') = s.id) AS shown
    FROM page_schedules s WHERE s.id = ? AND s.page_id = ?`)
    .bind(scope.id, scope.pageId).first<{ state: string; published_json: string | null; shown: number }>();
  if (row?.published_json == null) return false;
  return row.state === "active" || (row.state === "scheduled" && row.shown === 1);
}

/** Republishes the page without the cancelled schedule. Like a timed schedule start or end, it publishes the page's
 *  live content, never the owner's unpublished draft (job 7 item 2). A page that was never published is left alone. */
export async function republishAfterScheduleCancel(env: PublicationEnv, input: {
  businessId: string; pageId: string; actorId: string; idempotencyKey: string;
}): Promise<PublicationResult | null> {
  return republishLivePage(env, input, "cancel-republish");
}

/** Republishes a page that is already live so a live-state change (a cancelled schedule, an item sold out today) shows
 *  at once. Null for a page that was never published. `step` keeps each caller's idempotency keys apart. `ownerAsked`
 *  is for Publish products only: it takes every running schedule to the page. */
export async function republishLivePage(env: PublicationEnv, input: {
  businessId: string; pageId: string; actorId: string; idempotencyKey: string;
}, step: string, options: { auditOperation?: "publication.activate" | "publication.plan_tier_republish"; ownerAsked?: boolean } = {}): Promise<PublicationResult | null> {
  const page = await publicationState(env.DB, input);
  if (page.published_publication_id === null) return null;
  const key = `${input.idempotencyKey}:${step}`;
  return publishPage(env, { businessId: input.businessId, pageId: input.pageId, actorId: input.actorId,
    expectedDraftRevision: page.draft_revision, operationId: key, idempotencyKey: key, source: "live",
    // photos the live publication holds are not checked in R2 again (domain/publication.ts trustLivePhotos)
    trustLivePhotos: true, ...options });
}

/** Weekly hours show as soon as they are published: a live page is republished with them. Null for a page that was never
 *  published, which keeps them until the owner's first Publish. It does not trust the live photos, so it copies lost ones back. */
export async function publishWeeklyHours(env: PublicationEnv, input: {
  businessId: string; pageId: string; actorId: string; scheduleId: string; operationId: string; idempotencyKey: string;
}): Promise<PublicationResult | null> {
  const page = await publicationState(env.DB, input);
  if (page.published_publication_id === null) return null;
  return publishPage(env, { businessId: input.businessId, pageId: input.pageId, actorId: input.actorId,
    expectedDraftRevision: page.draft_revision, operationId: `${input.operationId}:weekly-hours`,
    idempotencyKey: `${input.idempotencyKey}:weekly-hours`, source: "live", changedScheduleId: input.scheduleId });
}

async function publicationState(db: PublicationEnv["DB"], scope: { businessId: string; pageId: string }) {
  const page = await db.prepare(`SELECT draft_revision, published_publication_id FROM business_pages
    WHERE id = ? AND business_id = ? AND deleted_at IS NULL`)
    .bind(scope.pageId, scope.businessId).first<{ draft_revision: number; published_publication_id: string | null }>();
  if (!page) throw new DomainError("page_not_found", 404);
  return page;
}

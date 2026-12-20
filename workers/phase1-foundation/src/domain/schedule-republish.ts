// Owns the page republish that follows cancelling a schedule that is live, so the page drops its hours, announcement,
// override or offer at once instead of keeping it until some later publish; also used by "Sold out today".
import { DomainError } from "./errors";
import { publishPage, type PublicationResult } from "./publication";

type PublicationEnv = Parameters<typeof publishPage>[0];

/** Whether the schedule is shown on the live page now. Read before cancelling, so the route can check publish rights. */
export async function isScheduleLive(db: PublicationEnv["DB"], scope: { pageId: string; id: string }): Promise<boolean> {
  const row = await db.prepare("SELECT state, published_json FROM page_schedules WHERE id = ? AND page_id = ?")
    .bind(scope.id, scope.pageId).first<{ state: string; published_json: string | null }>();
  return row?.state === "active" && row.published_json !== null;
}

/** Republishes the page without the cancelled schedule. Like a timed schedule start or end, it publishes the page's
 *  live content, never the owner's unpublished draft (job 7 item 2). A page that was never published is left alone. */
export async function republishAfterScheduleCancel(env: PublicationEnv, input: {
  businessId: string; pageId: string; actorId: string; idempotencyKey: string;
}): Promise<PublicationResult | null> {
  return republishLivePage(env, input, "cancel-republish");
}

/** Republishes a page that is already live so a live-state change (a cancelled schedule, an item sold out today) shows
 *  at once. Null for a page that was never published. `step` keeps each caller's idempotency keys apart. */
export async function republishLivePage(env: PublicationEnv, input: {
  businessId: string; pageId: string; actorId: string; idempotencyKey: string;
}, step: string, auditOperation?: "publication.activate" | "publication.plan_tier_republish"): Promise<PublicationResult | null> {
  const page = await env.DB.prepare(`SELECT draft_revision, publication_version FROM business_pages
    WHERE id = ? AND business_id = ? AND deleted_at IS NULL`)
    .bind(input.pageId, input.businessId).first<{ draft_revision: number; publication_version: number }>();
  if (!page) throw new DomainError("page_not_found", 404);
  if (page.publication_version < 1) return null;
  const key = `${input.idempotencyKey}:${step}`;
  return publishPage(env, { businessId: input.businessId, pageId: input.pageId, actorId: input.actorId,
    expectedDraftRevision: page.draft_revision, operationId: key, idempotencyKey: key, source: "live",
    // photos the live publication holds are not checked in R2 again (domain/publication.ts trustLivePhotos)
    trustLivePhotos: true, ...(auditOperation ? { auditOperation } : {}) });
}

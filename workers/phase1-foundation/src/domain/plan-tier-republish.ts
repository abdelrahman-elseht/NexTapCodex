// Owns republishing a business's live pages after NexTap changes its plan tier, so the public pages, the waiter page and
// the free-item page show the new tier's features at once instead of at the owner's next publish. Like a timed schedule
// start, it publishes each page's live content, never the owner's unpublished draft (job 7 item 2). Excludes the tier change itself (domain/entitlements.ts).
import { DomainError } from "./errors";
import { republishLivePage } from "./schedule-republish";

type RepublishEnv = Parameters<typeof republishLivePage>[0];

export interface PageRepublish { pageId: string; republished: boolean; error?: string }

/** Republishes every live page of the business, one after another. A page that fails keeps its old publication and is
 *  reported with its error code; the tier change stays saved. `revision` is the business revision after the change, so
 *  a retry of the same change replays instead of publishing twice. */
export async function republishAfterTierChange(env: RepublishEnv, input: { businessId: string; actorId: string; revision: number }): Promise<PageRepublish[]> {
  const pages = await env.DB.prepare(`SELECT id FROM business_pages WHERE business_id = ? AND deleted_at IS NULL AND publication_version >= 1
    ORDER BY id`).bind(input.businessId).all<{ id: string }>();
  const results: PageRepublish[] = [];
  for (const { id } of pages.results ?? []) {
    try {
      const published = await republishLivePage(env, { businessId: input.businessId, pageId: id, actorId: input.actorId,
        idempotencyKey: `plan-tier:${input.businessId}:${input.revision}` }, `page:${id}`, { auditOperation: "publication.plan_tier_republish" });
      results.push({ pageId: id, republished: published !== null });
    } catch (error) {
      results.push({ pageId: id, republished: false, error: error instanceof DomainError ? error.code : "publish_failed" });
    }
  }
  return results;
}

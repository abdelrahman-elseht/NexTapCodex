// Owns the bot's request to publish a page after a menu change. Phase 3 publishes at once; the batching queue (2-minute
// window, "publish now", soft daily cap, no publish when nothing changed) replaces immediatePublisher behind the same
// interface. Excludes what changed (the domain functions) and whether to ask first (commands.ts).
import type { Env } from "../env";
import { publishCatalogArtifact } from "../domain/catalog-publication";
import { republishLivePage } from "../domain/schedule-republish";
import { getCatalog } from "../domain/catalog";
import { DomainError } from "../domain/errors";
import type { BotPerson } from "./links";

export type PublishUrgency = "instant" | "batched";
export type PublishOutcome = { status: "published" } | { status: "scheduled"; atUtc: string } | { status: "unchanged" } | { status: "failed"; code: string };

export interface Publisher {
  /** After a catalog draft change: publish the catalog and the live page. */
  publishCatalog(person: BotPerson, urgency: PublishUrgency): Promise<PublishOutcome>;
  /** After a live-state change (sold out today, an offer stopped): republish the live page only, at once. */
  republishLive(person: BotPerson): Promise<PublishOutcome>;
}

export function immediatePublisher(env: Env): Publisher {
  return {
    async publishCatalog(person) {
      try {
        const catalog = await getCatalog(env.DB, { businessId: person.businessId, pageId: person.pageId });
        if (!catalog) return { status: "failed", code: "page_not_found" };
        if (catalog.revision === catalog.publishedRevision) return { status: "unchanged" };
        const publishedAt = new Date().toISOString();
        await publishCatalogArtifact(env, { businessId: person.businessId, pageId: person.pageId, expectedRevision: catalog.revision,
          actorId: person.actor.identityId, publishedAt });
        await republishLivePage(env, { businessId: person.businessId, pageId: person.pageId, actorId: person.actor.identityId,
          idempotencyKey: crypto.randomUUID() }, "bot-catalog-republish");
        return { status: "published" };
      } catch (error) {
        if (error instanceof DomainError) return { status: "failed", code: error.code };
        throw error;
      }
    },
    async republishLive(person) {
      try {
        const result = await republishLivePage(env, { businessId: person.businessId, pageId: person.pageId, actorId: person.actor.identityId,
          idempotencyKey: crypto.randomUUID() }, "bot-live-republish");
        return result ? { status: "published" } : { status: "unchanged" };
      } catch (error) {
        if (error instanceof DomainError) return { status: "failed", code: error.code };
        throw error;
      }
    },
  };
}

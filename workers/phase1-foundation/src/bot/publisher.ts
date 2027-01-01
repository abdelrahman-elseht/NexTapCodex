// Owns the interface the bot uses to publish after a change; publish-queue.ts implements it (batching, publish now,
// soft daily cap, no publish when nothing changed). Excludes what changed and whether to ask first.
import type { BotPerson } from "./links";

export type PublishUrgency = "instant" | "batched";
export type PublishOutcome = { status: "published" } | { status: "scheduled"; atUtc: string } | { status: "unchanged" } | { status: "failed"; code: string };

export interface Publisher {
  /** After a catalog draft change: publish the catalog and the live page. */
  publishCatalog(person: BotPerson, urgency: PublishUrgency): Promise<PublishOutcome>;
  /** After a live-state change (sold out today, an offer stopped): republish the live page only, at once. `showSchedule`: a
   *  schedule just published, which guests do not see yet. */
  republishLive(person: BotPerson, showSchedule?: string): Promise<PublishOutcome>;
  /** After order stops changed: the page's static copies only, with no publish (a failure is the cron's to repair). */
  syncStops(person: BotPerson): Promise<void>;
}

// Owns the confirmed writes of an offer on one item or a meal and their Undo, through confirmed-change.ts, as the schedule the owner app stores
// (domain/schedules.ts), so the app opens and changes it. One that starts now is put on the page at once; a planned start waits for the cron.
// Excludes checkout offers (offer-write.ts), the checks before a yes (timed-offer-check.ts) and the conversation.
import { contentPrint } from "../domain/content-print";
import { DomainError } from "../domain/errors";
import { cancelSchedule, listSchedules, publishSchedule, saveScheduleDraft, type ScheduleRecord } from "../domain/schedules";
import type { ActionContext } from "./chat";
import { runLiveChange, undoLiveChange } from "./confirmed-change";
import { botMay } from "./links";
import { checkTimedOffer, type NewTimedOffer } from "./timed-offer-check";
import { timedOfferText as say } from "./timed-offer-texts";
import { offerPrint, readOfferMenu, readTimedOffers, scopeOf, timedOfferLine, worthOf, type OfferContent, type TimedOffer } from "./timed-offers";

export const TIMED_OFFER_MADE = "telegram.timed_offer.make", TIMED_OFFER_ENDED = "telegram.timed_offer.end";
const ENTITY = "page_schedule";
/** `print`: the offer as the make left it. `worth`: what an ended one did to the prices. */
type Recorded = { print?: string; worth?: string };

const refusals = { feature_not_entitled: say.refused.not_in_plan, schedule_overlap: say.overlaps, invalid_offer_products: say.itemsGone, invalid_offer_choices: say.refused.too_many_choices,
  timed_offer_over: say.over, timed_offer_time_over: say.timeOver, schedule_already_ended: say.timeOver, timed_offer_changed: say.changedMeanwhile, timed_offer_changed_since: say.changedSince };
const refused = (code: keyof typeof refusals | "timed_offer_refused") => new DomainError(code, 409);

/** What the owner app's schedule routes ask for: planned changes, or the Offers switch alone; and publishing, since the page changes now. */
export async function timedOfferCapabilities(ctx: ActionContext): Promise<string[]> {
  return [await botMay(ctx.db, ctx.person, "schedule:manage") ? "schedule:manage" : "catalog:offers_edit", "page:publish"];
}

const fence = (row: Pick<ScheduleRecord, "id" | "revision" | "generation">) => ({ id: row.id, expectedRevision: row.revision, expectedGeneration: row.generation, idempotencyKey: crypto.randomUUID() });
const cancel = (ctx: ActionContext, row: Pick<ScheduleRecord, "id" | "revision" | "generation">) => cancelSchedule(ctx.db, { ...scopeOf(ctx), ...fence(row), cancelledAt: ctx.now.toISOString() });

/** Saves and publishes one; a start that has passed means now, as in the app. What was saved is taken back when publishing refuses. */
async function put(ctx: ActionContext, each: { timezone: string; startsAtUtc: string; endsAtUtc: string; draft: unknown }): Promise<ScheduleRecord> {
  const now = ctx.now.toISOString(), startsAtUtc = new Date(Math.max(Date.parse(each.startsAtUtc), ctx.now.getTime())).toISOString();
  const saved = await saveScheduleDraft(ctx.db, { ...scopeOf(ctx), id: crypto.randomUUID(), kind: "offer", expectedRevision: 0, expectedGeneration: 0, timezone: each.timezone, allDay: false,
    startsAtUtc, endsAtUtc: each.endsAtUtc, draft: each.draft, updatedAt: now, idempotencyKey: crypto.randomUUID() });
  try { return await publishSchedule(ctx.db, { ...scopeOf(ctx), ...fence(saved), operationId: crypto.randomUUID(), publishedAt: now }); } catch (error) { await cancel(ctx, saved); throw error; }
}
/** A planned one is not on the page yet, so there is nothing to show. */
const shows = (row: ScheduleRecord) => ({ showSchedule: row.state === "active" ? row.id : undefined });

/** `print`: the one `checkTimedOffer` gave with what the owner said yes to. */
export async function makeTimedOffer(ctx: ActionContext, offer: NewTimedOffer, print: string): Promise<void> {
  const check = await checkTimedOffer(ctx, offer);
  await runLiveChange(ctx, { operation: TIMED_OFFER_MADE, entityType: ENTITY, capabilities: await timedOfferCapabilities(ctx), done: say.made(check.line ?? ""),
    refusals: { ...refusals, timed_offer_refused: check.refusals.map(({ line }) => line).join("\n") },
    write: async () => {
      if (check.refusals.length) throw refused("timed_offer_refused");
      if (check.print !== print) throw refused("timed_offer_changed");
      const made = await put(ctx, { ...offer, timezone: check.timeZone, draft: check.draft });
      return { entityId: made.id, ...shows(made), recorded: { print: offerPrint(made) } satisfies Recorded };
    } });
}

/** `shown`: the offer the owner said yes to ending, from `readTimedOffers`; its id and print are enough. */
export async function endTimedOffer(ctx: ActionContext, shown: Pick<TimedOffer, "id" | "print">): Promise<void> {
  const offer = (await readTimedOffers(ctx)).find((each) => each.id === shown.id), { timeZone } = await readOfferMenu(ctx, []);
  await runLiveChange(ctx, { operation: TIMED_OFFER_ENDED, entityType: ENTITY, capabilities: await timedOfferCapabilities(ctx), refusals, done: say.ended(offer ? timedOfferLine(offer, timeZone, ctx.now) : ""),
    write: async () => {
      if (!offer) throw refused("timed_offer_over");
      if (offer.print !== shown.print) throw refused("timed_offer_changed");
      await cancel(ctx, offer);
      return { entityId: offer.id, recorded: { worth: contentPrint(offer.worth) } satisfies Recorded };
    } });
}

/** What an offer was, for the result of its Undo. */
async function lineOf(ctx: ActionContext, id: string): Promise<string> {
  const row = (await listSchedules(ctx.db, scopeOf(ctx))).find((each) => each.id === id), content = row?.published as OfferContent | null | undefined;
  if (!row?.startsAtUtc || !row.endsAtUtc || !content) return "";
  const menu = await readOfferMenu(ctx, content.productIds);
  return timedOfferLine({ ...worthOf(menu, content), startsAtUtc: row.startsAtUtc, endsAtUtc: row.endsAtUtc }, menu.timeZone, ctx.now);
}

/** Undo of a make ends it; Undo of an end makes it again with the same content and end. Either only while what the owner saw still holds. */
export async function undoTimedOffer(ctx: ActionContext, audit: { id: string; operation: string; entity_id: string; metadata_json: string }): Promise<void> {
  const recorded = JSON.parse(audit.metadata_json) as Recorded, wasMade = audit.operation === TIMED_OFFER_MADE, line = await lineOf(ctx, audit.entity_id);
  await undoLiveChange(ctx, audit.id, { capabilities: await timedOfferCapabilities(ctx), refusals, done: (wasMade ? say.undoneMake : say.undoneEnd)(line),
    write: async () => {
      const row = (await listSchedules(ctx.db, scopeOf(ctx))).find((each) => each.id === audit.entity_id);
      if (!row) throw refused("timed_offer_changed_since");
      if (wasMade) {
        if ((row.state !== "active" && row.state !== "scheduled") || offerPrint(row) !== recorded.print) throw refused("timed_offer_changed_since");
        await cancel(ctx, row);
        return;
      }
      const { published, startsAtUtc, endsAtUtc } = row;
      if (!startsAtUtc || !endsAtUtc || Date.parse(endsAtUtc) <= ctx.now.getTime()) throw refused("timed_offer_time_over");
      // an edit that waited in the app is not what guests had, and other prices would make it another offer
      const content = published as OfferContent, menu = await readOfferMenu(ctx, content.productIds);
      if (contentPrint(row.draft) !== contentPrint(published) || contentPrint(worthOf(menu, content).worth) !== recorded.worth) throw refused("timed_offer_changed_since");
      return shows(await put(ctx, { timezone: row.timezone, startsAtUtc, endsAtUtc, draft: published }));
    } });
}

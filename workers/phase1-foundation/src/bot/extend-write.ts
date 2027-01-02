// Owns the confirmed write of another last day for a checkout offer (domain/order-deal-edit.ts) and for an item or meal offer
// (domain/schedules.ts: saved then published, as the owner app does, with its plan, image and overlap checks), each through
// confirmed-change.ts, and the Undo of both while nothing changed since. A special menu is saved by its own steps (special-menu-save.ts).
// Excludes what is asked (extend.ts).
import { DomainError } from "../domain/errors";
import { readDealCopies, setDealEnd, type DealCopies } from "../domain/order-deal-edit";
import { listSchedules, publishSchedule, saveScheduleDraft, type ScheduleRecord } from "../domain/schedules";
import type { ActionContext } from "./chat";
import { runLiveChange, undoLiveChange } from "./confirmed-change";
import { extendText as words } from "./extend-texts";
import { botMay } from "./links";
import { shortPrint } from "./special-menu-draft";
import { offerText } from "./texts";

export const DEAL_EXTENDED = "page.order_deal.extend", OFFER_EXTENDED = "telegram.offer.extend";
type Row = { id: string; operation: string; entity_id: string; metadata_json: string };
/** `old`: the end as it is said. */
interface Recorded { old: string; was: string }
interface DealRecorded extends Recorded { /** A print of each copy the change left. */ left: Partial<Record<keyof DealCopies, string>> }
interface OfferRecorded extends Recorded { revision: number; generation: number }

const scope = ({ person }: ActionContext) => ({ businessId: person.businessId, pageId: person.pageId, actorId: person.actor.identityId });
const SIDES = ["draft", "live"] as const;
const copiesWhere = (copies: DealCopies, fits: (side: keyof DealCopies) => boolean): DealCopies => Object.fromEntries(SIDES.filter((side) => copies[side] && fits(side)).map((side) => [side, copies[side]]));
const printOf = (copy: unknown) => shortPrint(JSON.stringify(copy));

/** `was`: the last day the owner saw. A draft that already has another one keeps it: that is an edit still to be published. */
export const extendDeal = (ctx: ActionContext, offerId: string, was: string, to: string | null, said: { old: string; done: string }) => runLiveChange(ctx, {
  operation: DEAL_EXTENDED, entityType: "page_order_deal", done: said.done,
  refusals: { feature_not_entitled: offerText.notInPlan, offer_not_found: words.gone },
  write: async () => {
    const copies = await readDealCopies(ctx.db, scope(ctx), offerId), guests = copies.live ? "live" : "draft";
    if (copies[guests]?.to !== was) throw new DomainError("offer_unchanged", 409);
    const { after } = await setDealEnd(ctx.db, { ...scope(ctx), offerId, to, only: copiesWhere(copies, (side) => copies[side]!.to === was) });
    return { entityId: offerId, recorded: { old: said.old, was, left: Object.fromEntries(Object.entries(after).map(([side, copy]) => [side, printOf(copy)])) } satisfies DealRecorded };
  },
});

/** The owner app lets the planned changes switch or the offers one do this, with publishing. */
export const offerCapabilities = async (ctx: ActionContext): Promise<string[]> => [await botMay(ctx.db, ctx.person, "schedule:manage") ? "schedule:manage" : "catalog:offers_edit", "page:publish"];
const offerRefusals = { feature_not_entitled: offerText.notInPlan, schedule_overlap: words.overlap, image_count_limit_exceeded: words.images, media_reference_invalid: words.inApp, invalid_offer_products: words.itemsGone,
  invalid_offer: words.inApp, invalid_offer_choices: words.inApp, invalid_local_schedule_time: words.inApp, invalid_all_day_schedule: words.inApp, schedule_not_found: words.gone, schedule_already_ended: words.oldEndPassed };

/** Saves and publishes the offer with this end. A publish that is refused puts the saved end back, so nothing is half done. */
async function moveEnd(ctx: ActionContext, row: ScheduleRecord, endsAtUtc: string): Promise<ScheduleRecord> {
  const at = ctx.now.toISOString(), fence = (of: ScheduleRecord) => ({ id: of.id, expectedRevision: of.revision, expectedGeneration: of.generation, idempotencyKey: crypto.randomUUID() });
  const save = (of: ScheduleRecord, end: string | null) => saveScheduleDraft(ctx.db, { ...scope(ctx), ...fence(of), kind: of.kind, timezone: of.timezone, allDay: of.allDay, localStart: of.localStart, localEnd: of.localEnd,
    selectedUtcOffset: of.selectedUtcOffset, startsAtUtc: of.startsAtUtc, endsAtUtc: end, draft: of.draft, updatedAt: at });
  const saved = await save(row, endsAtUtc);
  try { return await publishSchedule(ctx.db, { ...scope(ctx), ...fence(saved), operationId: crypto.randomUUID(), publishedAt: at }); } catch (error) {
    await save(saved, row.endsAtUtc);
    throw error;
  }
}

/** `row` is the offer the yes was asked about: a save made since then is a refusal. */
export const extendOffer = async (ctx: ActionContext, row: ScheduleRecord, endsAtUtc: string, said: { old: string; done: string }) => runLiveChange(ctx, {
  operation: OFFER_EXTENDED, entityType: "page_schedule", capabilities: await offerCapabilities(ctx), refusals: offerRefusals, done: said.done,
  write: async () => {
    const { revision, generation } = await moveEnd(ctx, row, endsAtUtc);
    return { entityId: row.id, showSchedule: row.id, recorded: { old: said.old, was: row.endsAtUtc!, revision, generation } satisfies OfferRecorded };
  },
});

/** Puts the last day back from the change's audit row. */
export async function undoExtend(ctx: ActionContext, row: Row): Promise<void> {
  const recorded = JSON.parse(row.metadata_json) as DealRecorded | OfferRecorded, done = words.undone(recorded.old);
  if ("left" in recorded) {
    await undoLiveChange(ctx, row.id, { done, refusals: { offer_not_found: words.changedSince, offer_unchanged: words.changedSince }, write: async () => {
      const copies = await readDealCopies(ctx.db, scope(ctx), row.entity_id);
      if (Object.entries(recorded.left).some(([side, print]) => printOf(copies[side as keyof DealCopies]) !== print)) throw new DomainError("offer_unchanged", 409);
      await setDealEnd(ctx.db, { ...scope(ctx), offerId: row.entity_id, to: recorded.was, only: copiesWhere(copies, (side) => recorded.left[side] !== undefined) });
    } });
    return;
  }
  await undoLiveChange(ctx, row.id, { done, capabilities: await offerCapabilities(ctx), refusals: { ...offerRefusals, offer_unchanged: words.changedSince }, write: async () => {
    const now = (await listSchedules(ctx.db, scope(ctx))).find((each) => each.id === row.entity_id);
    if (!now || now.state !== "active" || now.revision !== recorded.revision || now.generation !== recorded.generation) throw new DomainError("offer_unchanged", 409);
    if (Date.parse(recorded.was) <= ctx.now.getTime()) throw new DomainError("schedule_already_ended", 422);
    await moveEnd(ctx, now, recorded.was);
    return { showSchedule: now.id };
  } });
}

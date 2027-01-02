// Owns the three writes of a confirmed checkout offer, each through confirmed-change.ts: making one, ending one, and the
// Undo of either while the offer still says what that change left. Excludes asking (offers.ts) and the page edit itself
// (domain/order-deal-edit.ts).
import { addOrderDeal, readDealCopies, switchOrderDeal, type DealCopies, type NewDeal } from "../domain/order-deal-edit";
import { MAX_ORDER_DEALS, type OrderDeal } from "../domain/order-deals";
import { DomainError } from "../domain/errors";
import type { ActionContext } from "./chat";
import { runLiveChange, undoLiveChange } from "./confirmed-change";
import { runningDeals } from "./offer-deals";
import { shownMenu } from "./offer-items";
import { offerText } from "./texts";

export const OFFER_ADDED = "page.order_deal.add";
export const OFFER_ENDED = "page.order_deal.end";
const ENTITY = "page_order_deal";

const scopeOf = (ctx: ActionContext) => ({ businessId: ctx.person.businessId, pageId: ctx.person.pageId, actorId: ctx.person.actor.identityId });

export const makeOffer = (ctx: ActionContext, offer: NewDeal, line: string) => runLiveChange(ctx, {
  operation: OFFER_ADDED, entityType: ENTITY, done: offerText.made(line),
  refusals: { feature_not_entitled: offerText.notInPlan, invalid_offer_items: offerText.itemsGone, invalid_order_deals: offerText.tooMany(MAX_ORDER_DEALS) },
  write: async () => {
    const deal = await addOrderDeal(ctx.db, { ...scopeOf(ctx), offer });
    return { entityId: deal.id, recorded: { copies: { draft: deal, live: deal } } };
  },
});

export const endOffer = (ctx: ActionContext, offerId: string, line: string) => runLiveChange(ctx, {
  operation: OFFER_ENDED, entityType: ENTITY, done: offerText.ended(line),
  refusals: { offer_not_found: offerText.alreadyEnded, offer_unchanged: offerText.alreadyEnded },
  write: async () => ({ entityId: offerId, recorded: { copies: await switchOrderDeal(ctx.db, { ...scopeOf(ctx), offerId, on: false }) } }),
});

/** Puts one of the two changes back from its audit row. */
export async function undoOffer(ctx: ActionContext, row: { id: string; operation: string; entity_id: string; metadata_json: string }): Promise<void> {
  const { copies } = JSON.parse(row.metadata_json) as { copies: DealCopies };
  const added = row.operation === OFFER_ADDED, offerId = row.entity_id;
  const left = (deal: OrderDeal) => JSON.stringify({ ...deal, on: added });
  const { line } = await runningDeals(ctx, (await shownMenu(ctx)).items), undone = copies.live ?? copies.draft;
  await undoLiveChange(ctx, row.id, {
    done: (added ? offerText.undoneNew : offerText.undoneEnd)(undone ? line(undone) : ""),
    refusals: { offer_not_found: offerText.changedSince, offer_unchanged: offerText.changedSince },
    write: async () => {
      const now = await readDealCopies(ctx.db, scopeOf(ctx), offerId);
      // one changed copy refuses both, so an offer is never put back on the page only or in the draft only
      const same = (side: keyof DealCopies) => !copies[side] || JSON.stringify(now[side]) === left(copies[side]);
      if (!same("draft") || !same("live")) throw new DomainError("offer_unchanged", 409);
      await switchOrderDeal(ctx.db, { ...scopeOf(ctx), offerId, on: !added, only: copies });
    },
  });
}

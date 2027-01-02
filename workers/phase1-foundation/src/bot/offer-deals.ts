// Owns the page's checkout offers as the conversations about offers read them: the ones switched on and how to word one, and a new one as it
// would be stored, to tell a second just like it. Read only. Excludes item and meal offers (timed-offers.ts) and the writes (offer-write.ts).
import { listLiveDeals, timesOf, type NewDeal } from "../domain/order-deal-edit";
import { dealHasEnded, type OrderDeal } from "../domain/order-deals";
import { itemName } from "./actions";
import type { ActionContext } from "./chat";
import type { SearchItem } from "./item-search";
import { dealLine } from "./offer-words";
import { readRunningOffers } from "./report-offers";
import { reportText } from "./texts";

const scopeOf = (ctx: ActionContext) => ({ businessId: ctx.person.businessId, pageId: ctx.person.pageId });
export const dealOf = (offer: NewDeal): OrderDeal => offer.kind === "order_off"
  ? { id: "", on: true, kind: "order_off", pct: offer.pct, ...(offer.minSubtotalMinor ? { minSubtotalMinor: offer.minSubtotalMinor } : {}), ...timesOf(offer.when) }
  : offer.kind === "item_off" ? { id: "", on: true, kind: "buy_get", buy: 0, get: 0, pct: offer.pct, productIds: [offer.itemId], ...timesOf(offer.when) }
  : { id: "", on: true, kind: "buy_get", buy: offer.buy, get: offer.get, productIds: [offer.buyItemId], ...(offer.getItemId && offer.getItemId !== offer.buyItemId ? { freeIds: [offer.getItemId] } : {}), ...timesOf(offer.when) };
/** What an offer does, without its id and names, to tell a second one just like it (which would count twice). */
export const shapeOf = (deal: OrderDeal) => JSON.stringify(Object.entries({ ...deal, id: null, name: null, i18n: null }).sort(([a], [b]) => a.localeCompare(b)));

/** The page's offers switched on and not past their last day (one outside its hours now counts too), and how to word one. */
export async function runningDeals(ctx: ActionContext, items: readonly SearchItem[]) {
  const scheduled = await readRunningOffers(ctx.db, ctx.person, ctx.now), names = new Map(items.map((item) => [item.id, itemName(item)]));
  const money = (minor: number) => reportText.money(minor, scheduled.currency);
  return { scheduled, line: (deal: OrderDeal) => dealLine(deal, money, names),
    on: (await listLiveDeals(ctx.db, scopeOf(ctx))).filter((deal) => deal.on && !dealHasEnded(deal, ctx.now)) };
}

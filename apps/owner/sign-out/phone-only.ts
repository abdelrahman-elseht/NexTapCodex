// Owns what signing out must say about this phone's orders: all of them (what the download holds, as the download reminder
// does) and how many the account is not known to hold, compared by order id. Reads Order history once per page with orders.
import { ownerRequest } from "../api";
import { loadHistory } from "../order-history/server";
import { listAllKeptOrders, type KeptOrder } from "../order-history/store";

/** `missing`: orders the account's answer does not list. `sure`: it listed everything, so those are only on this phone;
 * false when a day could not be read, older days were not in the answer (also without Pro), or the account could not be asked. */
export type PhoneOrders = { orders: KeptOrder[]; missing: number; sure: boolean };
type Businesses = { businesses: Array<{ businessId: string; pages: Array<{ pageId: string }> }> };

const WAIT_MS = 8000;

async function compare(kept: KeptOrder[]): Promise<PhoneOrders> {
  const { businesses } = await ownerRequest<Businesses>("/owner/discovery");
  let missing = 0, sure = true;
  for (const pageId of new Set(kept.map((order) => order.pageId))) {
    const mine = kept.filter((order) => order.pageId === pageId);
    const business = businesses.find((one) => one.pages.some((page) => page.pageId === pageId));
    // a page this account no longer has: nothing holds its orders for them
    if (!business) { missing += mine.length; continue; }
    try {
      const answer = await loadHistory(business.businessId, pageId);
      const listed = new Set(answer.orders.map((order) => order.id));
      const unlisted = mine.filter((order) => !order.id || !listed.has(order.id)).length;
      missing += unlisted;
      // an order not listed may still be on a day the answer left out, also the days a plan without Pro does not show
      if (unlisted && (answer.more !== null || answer.failed?.length || answer.locked)) sure = false;
    } catch { missing += mine.length; sure = false; }
  }
  return { orders: kept, missing, sure };
}

export async function phoneOrders(): Promise<PhoneOrders> {
  const kept = await listAllKeptOrders().catch(() => []);
  if (!kept.length) return { orders: [], missing: 0, sure: true };
  const unknown: PhoneOrders = { orders: kept, missing: kept.length, sure: false };
  return Promise.race([compare(kept).catch(() => unknown), new Promise<PhoneOrders>((done) => setTimeout(() => done(unknown), WAIT_MS))]);
}

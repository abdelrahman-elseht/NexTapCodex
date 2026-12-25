// Owns finding the orders that exist only on this phone, so signing out can say so before it removes them: the account no
// longer lists them (older than it keeps), or it could not be asked. Reads Order history once per page with orders here.
import { ownerRequest } from "../api";
import { loadHistory, olderOnPhone } from "../order-history/server";
import { listAllKeptOrders, type KeptOrder } from "../order-history/store";

/** `checked` false: the account could not be asked, so every order not known to be there is counted. */
export type PhoneOnly = { orders: KeptOrder[]; checked: boolean };
type Businesses = { businesses: Array<{ businessId: string; pages: Array<{ pageId: string }> }> };

const WAIT_MS = 8000;

async function compare(kept: KeptOrder[]): Promise<PhoneOnly> {
  const { businesses } = await ownerRequest<Businesses>("/owner/discovery");
  let checked = true;
  const orders: KeptOrder[] = [];
  for (const pageId of new Set(kept.map((order) => order.pageId))) {
    const mine = kept.filter((order) => order.pageId === pageId);
    const business = businesses.find((one) => one.pages.some((page) => page.pageId === pageId));
    // a page this account no longer has: nothing holds its orders for them
    if (!business) { orders.push(...mine); continue; }
    try {
      const answer = await loadHistory(business.businessId, pageId);
      orders.push(...olderOnPhone(mine, answer.since, answer.orders));
    } catch { orders.push(...mine); checked = false; }
  }
  return { orders: orders.sort((a, b) => b.receivedAt - a.receivedAt), checked };
}

export async function phoneOnlyOrders(): Promise<PhoneOnly> {
  const kept = await listAllKeptOrders().catch(() => []);
  if (!kept.length) return { orders: [], checked: true };
  const unknown: PhoneOnly = { orders: kept, checked: false };
  return Promise.race([compare(kept).catch(() => unknown), new Promise<PhoneOnly>((done) => setTimeout(() => done(unknown), WAIT_MS))]);
}

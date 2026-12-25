// An order too big for one notification arrives with its last lines cut (the Worker's domain/pager-push.ts; `truncated`
// counts them). The screens that show such an order in full read the rest here, once each. An order that arrived whole asks
// for nothing. The owner's page reads them from order history (../order-history/server.ts wholeItems); a cashier phone, which
// may not read history, asks for that one order (routes/owner-counter.ts `/orders/:id/lines`).
import { useEffect, useState } from "react";
import { counterCall } from "./counter/counter-api";
import { cleanPagerOrder, type PagerOrder, type PagerOrderItem } from "./pager-order";

/** All of the order's lines; null when the server has no more than these. Throws when they could not be read. */
export type ReadLines = (order: PagerOrder) => Promise<PagerOrderItem[] | null>;

/** The reads made since the app opened, by order, so the ring and the open order share one. A failed one is forgotten: the
 * next screen that shows the order tries again. */
const reads = new Map<string, Promise<PagerOrderItem[] | null>>();

/** A cashier phone's read, under its `/owner/businesses/<id>/pages/<id>/counter`. */
export const cashierLines = (base: string): ReadLines => async (order) => {
  const answer = await counterCall<{ items?: unknown }>(`${base}/orders/${encodeURIComponent(order.id!)}/lines`);
  if (!answer.ok) {
    if (answer.status === 404) return null;
    throw new Error(answer.error);
  }
  const items = cleanPagerOrder({ items: answer.data.items }).items;
  return items.length > order.items.length ? items : null;
};

/** The order as a screen should list it: whole once the rest is read, else what the notification carried. */
export function useWholeOrder<T extends PagerOrder | null>(order: T, read: ReadLines | undefined): T {
  const [rest, setRest] = useState<{ id: string; items: PagerOrderItem[] } | null>(null);
  const cut = order?.id && order.truncated > 0 ? order.id : null;
  useEffect(() => {
    if (!cut || !order || !read) return;
    let current = true;
    let asked = reads.get(cut);
    if (!asked) {
      asked = read(order);
      reads.set(cut, asked);
      asked.catch(() => reads.delete(cut));
    }
    asked.then((items) => { if (current && items) setRest({ id: cut, items }); }, () => undefined);
    return () => { current = false; };
  }, [cut]);
  return order && rest && rest.id === order.id ? { ...order, items: rest.items, truncated: 0 } : order;
}

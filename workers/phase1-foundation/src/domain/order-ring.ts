// Owns "sent means a push service took it" for the guest's order (routes/pager.ts) and the waiter's scan of one
// (routes/owner-counter.ts): the ring after the order-book write, what a ring that reached nobody does to the order, and the
// piece of work that a caller who disconnects does not stop.
import type { OrderBookApi, TakenOrder } from "./order-book";
import type { PagerBackground } from "./pager-push";

/** Hands `work` (from the order-book write to the end of the ring) to the Worker's waitUntil and waits for it, so it ends
 * even when the caller's phone drops the connection. */
export function finishWork<T>(background: PagerBackground | undefined, work: Promise<T>): Promise<T> {
  background?.(work.catch(() => undefined));
  return work;
}

/**
 * Rings for an order that is in the book, and says whether a push service took it for a staff phone, on this try or another.
 * `first` is the try that wrote the order: when nothing takes it, its order goes (domain/order-book-send.ts). Any error in the
 * ring counts as nobody reached. `order` is what a later try writes again when the first one removed it meanwhile.
 */
export async function ringOrder(orders: OrderBookApi, order: TakenOrder, first: boolean, ring: () => Promise<{ delivered: number }>): Promise<boolean> {
  let delivered = 0;
  try { delivered = (await ring()).delivered; } catch (error) { console.error("pager_ring_failed", error instanceof Error ? error.name : "unknown"); }
  if (delivered) {
    // the alert is out: a book that cannot note it must not turn it into "not sent"
    if (!first) await orders.delivered(order).catch(() => undefined);
    return true;
  }
  return orders.release(order.orderId, first).catch(() => false);
}

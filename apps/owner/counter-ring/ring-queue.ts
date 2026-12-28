// What the cashier's red screen (cashier-ring.tsx) lists and what its main button does for each order. Pure; tested in
// tests/unit/cashier-ring-queue.test.ts.
import type { Holding } from "../screens/counter/orders/held-answer";
import type { OrderRecord } from "../screens/counter/orders/session";
import { keyOf, linesOf } from "../screens/counter/orders/tabs";
import type { PagerOrder } from "../screens/pager-order";
import { queueOf, type CounterOrder } from "./store";

/** The orders on the screen, oldest first: those that still wait, and those the guest cancelled while it rang, which stay
 * until a press. Out: one whose answer is held or on its way, one answered (here, or on another phone by the opening check),
 * and one closed in New. A failed send is back in, so it is never lost. */
export function ringQueue<P>(orders: CounterOrder[], holding: Holding<P>, records: ReadonlyMap<string, OrderRecord>, calledOff: CounterOrder[] = []): CounterOrder[] {
  const onItsWay = new Set([holding.held, ...holding.sending].map((item) => item?.id));
  const off = new Set(calledOff.map((order) => order.tag));
  const waiting = queueOf(orders).filter((order) => order.answeredAt === undefined && !off.has(order.tag));
  return [...waiting, ...calledOff].sort((a, b) => a.at - b.at).filter((order) => {
    const lines = linesOf(order);
    if (lines?.id && onItsWay.has(lines.id)) return false;
    const marks = lines ? records.get(keyOf(lines))?.marks : undefined;
    return !marks?.state && !marks?.closedAt;
  });
}

/** "confirm" answers from the red screen, and stamps with it: the guest who ordered and the friends in a group order (owner,
 * Dec 27); "open" is for an order a person must look at first, or a group whose guest who ordered still has to give a number; "stop" for a test ring or an
 * order without its number, which has nothing to answer. */
export type RingKind = "confirm" | "open" | "stop";

export function ringKind(order: CounterOrder, lines: PagerOrder | null, { signedIn, gone, typed, loyalty }: {
  /** Confirming needs a signed-in cashier. */ signedIn: boolean;
  /** That cashier can give stamps. */ loyalty: boolean;
  /** The Worker said this order can no longer be answered. */ gone: boolean;
  /** A loyalty number was typed for it in New, which only New sends. */ typed: boolean;
}): RingKind {
  if (!lines?.id || order.test) return "stop";
  return signedIn && !lines.cancelled && !lines.repeat && !lines.flagged && !(lines.groupStamps && !(loyalty && lines.stamp)) && !gone && !typed ? "confirm" : "open";
}

/** How many items a waiting order's line says, and whether the notification cut some off. */
export const itemCount = (order: PagerOrder) => ({ count: order.items.reduce((sum, item) => sum + item.q, order.truncated), more: order.truncated > 0 });

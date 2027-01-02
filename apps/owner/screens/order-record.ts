// Writes what became of an order on this phone: the mark in order history (loaded only when used) and counter mode's note
// that it was answered, so it stops being Late. Shared by the order page (order-page.tsx, through order-card-state.ts) and
// the cashier's held answers (counter/orders/answers.ts).
import { counterRingWanted } from "../counter-ring/flag";
import type { OrderNow } from "./order-made";
import type { MarkAlready } from "./order-stamp";

/** Puts Done, Ignored, Stamped or a cancel on this phone's copy of the order. Ends when that is saved, or could not be: pass
 *  it to markAnswered / markOrderAnswered, which must not be kept before it. */
export const markKeptOrder = (id: string, state: "done" | "ignored" | "stamped" | "cancelled" | "guest-cancelled"): Promise<void> =>
  import("../order-history/store").then((history) => state === "guest-cancelled" ? history.markKeptFromWorker({ cancelled: [id] }) : history.markKeptOrder(id, state)).catch(() => undefined);

/** Tells counter mode (when this phone uses it) that the order was answered, so its list stops showing Late. */
export const markAnswered = (id: string, saved?: Promise<unknown>) => { if (counterRingWanted()) void import("../counter-ring/store").then((store) => store.markOrderAnswered(id, Date.now(), saved)).catch(() => undefined); };

/** The mark a Confirm or Ignore leaves: another phone's answer wins (an Ignore of a confirmed order changes nothing), and a
 *  cancel stays a cancel. */
export const answeredState = (action: "done" | "ignore", answer: { already?: MarkAlready | undefined; stamp?: { ok: boolean } | undefined }) =>
  answer.already?.guestCancelled ? "guest-cancelled" as const : answer.already?.staffCancelled ? "cancelled" as const
    : action === "ignore" && !answer.already ? "ignored" as const : answer.stamp?.ok ? "stamped" as const : "done" as const;

/** This phone's history learns what the Worker said of an order, as from a cancel push or the late-order read. */
export function recordCheck(id: string, answer: OrderNow): Promise<void> {
  if (answer.state === "ignored") return markKeptOrder(id, "ignored");
  else if (answer.cancelledBy === "staff") return markKeptOrder(id, "cancelled");
  else if (answer.cancelledBy || answer.ready || answer.received) return import("../order-history/store").then((history) => history.markKeptFromWorker({
    ...(answer.cancelledBy ? { cancelled: [id] } : {}), ...(answer.ready ? { ready: [id] } : {}), ...(answer.received ? { received: [id], receivedAges: { [id]: answer.receivedAge ?? 0 } } : {}) })).catch(() => undefined);
  return Promise.resolve();
}

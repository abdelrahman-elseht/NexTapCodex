// What a staff order card says and still offers (pager-order.tsx), from what the buttons pressed on it answered, what this
// phone kept about the order, and what the Worker said of it as the card opened. Pure; the card draws it.
import type { OrderNow } from "./order-made";
import type { MarkAlready } from "./order-stamp";

export type OrderFacts = {
  ar: boolean;
  /** A button here found another phone's answer, or the guest cancelled. */ already: MarkAlready | null;
  /** The Worker's word as the card opened; null while it asks, offline, or for an order it no longer holds. */ now: OrderNow | null;
  /** This phone's history: how it answered the order before, and whether it knows the order was made ready or received. */
  kept: { done: boolean; stamped: boolean; ignored: boolean; staffCancelled: boolean; made: boolean };
  /** On this card: confirmed with a stamp asked, a stamp shown, that stamp taken back, a stamp problem shown, Cancel used. */
  here: { confirmed: boolean; stamped: boolean; undone: boolean; stampError: boolean; cancelled: boolean };
  /** The order can be stamped from this card; `ownNumber`: it came with the guest's number. */
  canStamp: boolean; ownNumber: boolean;
};

export function orderSteps({ ar, already, now, kept, here, canStamp, ownNumber }: OrderFacts) {
  const guestCancelled = Boolean(already?.guestCancelled || now?.cancelledBy === "guest");
  const staffCancelled = !guestCancelled && Boolean(already?.staffCancelled || kept.staffCancelled || now?.cancelledBy === "staff");
  const cancelled = guestCancelled || staffCancelled;
  // ready or received means it was confirmed, on whichever phone
  const isConfirmed = !cancelled && (here.confirmed || kept.done || kept.stamped || kept.made || now?.state === "confirmed" || Boolean(now?.ready || now?.received) || Boolean(already));
  const ignored = !cancelled && !isConfirmed && (kept.ignored || now?.state === "ignored");
  // stamped on an earlier opening or another phone
  const stampedBefore = !here.undone && (kept.stamped || Boolean(now?.stamped));
  const otherPhone = ar ? "تم التأكيد بالفعل من هاتف آخر." : "Already confirmed on another phone.";
  const confirmedBy = (by: string) => ar ? `تم التأكيد بالفعل من ${by}.` : `Already confirmed by ${by}.`;
  const answeredHere = kept.done || kept.stamped;
  const status = guestCancelled ? (ar ? "ألغى العميل هذا الطلب قبل تأكيده. لا تحضّره." : "The guest cancelled this order before it was confirmed. Don't make it.")
    // after this card's own Cancel, CancelStep says it
    : staffCancelled ? (here.cancelled ? "" : ar ? "ألغى الموظفون هذا الطلب بعد تأكيده." : "Staff cancelled this order after confirming it.")
    : already ? (already.by ? confirmedBy(already.by) : otherPhone)
    : here.confirmed || here.stamped ? ""
    : now?.state === "confirmed" && now.by ? confirmedBy(now.by)
    : now?.state === "confirmed" && !answeredHere ? otherPhone
    : isConfirmed ? (ar ? "تم تأكيد الطلب." : "The order is confirmed.")
    : ignored ? (ar ? "تم تجاهله كطلب وهمي. أكّده فقط لو كان ذلك خطأ." : "Ignored as a fake order. Confirm it only if that was a mistake.") : "";
  const stampStep = canStamp && !here.confirmed && !here.stampError;
  // Confirm, or "Show the stamp" for an order with its own number that was stamped before
  const main: "confirm" | "show-stamp" | null = here.stamped || cancelled ? null : stampedBefore && ownNumber && stampStep ? "show-stamp" : isConfirmed ? null : "confirm";
  return {
    cancelled, isConfirmed, stampedBefore, status, main,
    ignore: main === "confirm" && !ignored,
    /** Confirmed earlier or elsewhere with no stamp yet: the stamp is the step left, without a second Confirm. */
    offerStamp: isConfirmed && stampStep && !stampedBefore,
  };
}

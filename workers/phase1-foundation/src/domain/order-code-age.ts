// Owns how old a guest's order code may be when a waiter or the staff phone scans it (owner, Dec 15: a time limit in
// place of signing the code). The code carries the minute its order was made (group-cart.js waiterCode `a`); a code with
// no time, older than ORDER_CODE_MAX_AGE_MS, or more than ORDER_CODE_AHEAD_MS ahead of the reader's clock is refused.
// The waiter page (public/profile-assets/waiter.js) keeps the same two numbers in its own copy.

/** A code is used within minutes of being drawn; three hours leaves room for a slow table and a busy floor. */
export const ORDER_CODE_MAX_AGE_MS = 3 * 60 * 60 * 1000;
/** Phone clocks drift a little; a code a few minutes in the future is still the same order. */
export const ORDER_CODE_AHEAD_MS = 15 * 60 * 1000;

/** Why a code can't be taken at nowMs, or null when it can: no time in it, too old, or ahead of this clock (the guest's
 * or this phone's clock is wrong, job 7: a day off read as "more than 3 hours old"). */
export function orderCodeProblem(orderedAtMs: number | undefined, nowMs: number): "no_time" | "old" | "ahead" | null {
  if (typeof orderedAtMs !== "number" || !Number.isFinite(orderedAtMs)) return "no_time";
  const age = nowMs - orderedAtMs;
  return age > ORDER_CODE_MAX_AGE_MS ? "old" : age < -ORDER_CODE_AHEAD_MS ? "ahead" : null;
}

/** True when an order made at orderedAtMs may still be taken at nowMs. */
export function orderCodeFresh(orderedAtMs: number | undefined, nowMs: number): boolean {
  return orderCodeProblem(orderedAtMs, nowMs) === null;
}

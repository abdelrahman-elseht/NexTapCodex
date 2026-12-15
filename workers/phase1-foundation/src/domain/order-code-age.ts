// Owns how old a guest's order code may be when a waiter or the staff phone scans it (owner, Dec 15: a time limit in
// place of signing the code). The code carries the minute its order was made (group-cart.js waiterCode `a`); a code with
// no time, older than ORDER_CODE_MAX_AGE_MS, or more than ORDER_CODE_AHEAD_MS ahead of the reader's clock is refused.
// The waiter page (public/profile-assets/waiter.js) keeps the same two numbers in its own copy.

/** A code is used within minutes of being drawn; three hours leaves room for a slow table and a busy floor. */
export const ORDER_CODE_MAX_AGE_MS = 3 * 60 * 60 * 1000;
/** Phone clocks drift a little; a code a few minutes in the future is still the same order. */
export const ORDER_CODE_AHEAD_MS = 15 * 60 * 1000;

/** True when an order made at orderedAtMs may still be taken at nowMs. */
export function orderCodeFresh(orderedAtMs: number | undefined, nowMs: number): boolean {
  if (typeof orderedAtMs !== "number" || !Number.isFinite(orderedAtMs)) return false;
  const age = nowMs - orderedAtMs;
  return age <= ORDER_CODE_MAX_AGE_MS && age >= -ORDER_CODE_AHEAD_MS;
}

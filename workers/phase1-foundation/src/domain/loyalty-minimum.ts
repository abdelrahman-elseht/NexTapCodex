// The loyalty minimum (owner, Dec 19): a stamp only for an order of at least the owner's amount, off (0) by default.
// An order with a server price is checked on its own total without the delivery fee (domain/order-book.ts
// stamp_total_minor). A stamp with no known total (the cashier's stamp by phone number, or an order sent with no server
// price) needs staff to confirm the bill reached the minimum (`meetsMinimum`), because the server cannot check it.
import { DomainError } from "./errors";
import type { LoyaltyProgram } from "./loyalty";

/** Most a minimum can be, in minor units (1,000,000.00 in the page's currency). */
export const MAX_MIN_ORDER_MINOR = 100_000_000;

/**
 * Throws when the minimum stops this stamp: below_minimum (a known total under it; details minimumMinor, totalMinor) or
 * minimum_confirm_required (no known total and staff did not confirm; details minimumMinor). A known total wins over
 * staff's word either way.
 */
export function requireMinimum(program: Pick<LoyaltyProgram, "minOrderMinor">, totalMinor: number | null, meetsMinimum: boolean | undefined): void {
  const minimumMinor = program.minOrderMinor;
  if (!(minimumMinor > 0)) return;
  if (totalMinor !== null) {
    if (totalMinor < minimumMinor) throw new DomainError("below_minimum", 409, undefined, { minimumMinor, totalMinor });
    return;
  }
  if (meetsMinimum !== true) throw new DomainError("minimum_confirm_required", 409, undefined, { minimumMinor });
}

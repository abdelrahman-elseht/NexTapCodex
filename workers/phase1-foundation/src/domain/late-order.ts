// Owns the rule for a "Late" order on the cashier screen and the limits of the owner's setting (minutes an incoming order
// may wait for an answer). Pure: no storage, no clock of its own. Persistence is domain/late-order-settings.ts; the cashier
// screen only renders what isLateOrder says (apps/owner/counter-ring/). Also the guest's countdown after a confirm (readyInMinutes).

/** Used when the business never saved a value. */
export const LATE_MINUTES_DEFAULT = 5;
export const LATE_MINUTES_MIN = 1;
export const LATE_MINUTES_MAX = 240;   // was 60; the owner sets it (owner rule 2026-12-13, migration 0036)

/** The owner's value when it is a whole number from 1 to 240; anything else (missing, fractional, out of range) is null. */
export function parseLateMinutes(value: unknown): number | null {
  return typeof value === "number" && Number.isInteger(value) && value >= LATE_MINUTES_MIN && value <= LATE_MINUTES_MAX ? value : null;
}

/** The business's setting, or the default when it is missing or invalid. */
export const lateMinutesOrDefault = (value: unknown): number => parseLateMinutes(value) ?? LATE_MINUTES_DEFAULT;

/** When an order that arrived at `arrivedAt` (ms) turns Late. */
export const lateDueAt = (arrivedAt: number, minutes: unknown): number => arrivedAt + lateMinutesOrDefault(minutes) * 60_000;

/** Late = nobody answered (Confirm or Ignore) and the wait has reached `minutes`. An answered order is never late. */
export function isLateOrder(input: { arrivedAt: number; answeredAt: number | null; minutes: unknown; now: number }): boolean {
  if (input.answeredAt !== null) return false;
  return input.now >= lateDueAt(input.arrivedAt, input.minutes);
}

/** The guest's countdown (owner, Dec 20): minutes the owner adds to the order's longest item time, 5 unless they saved another. */
export const READY_BUFFER_DEFAULT = 5;
export const READY_BUFFER_MIN = 0;
export const READY_BUFFER_MAX = 60;
export const readyBufferOrDefault = (value: unknown): number =>
  typeof value === "number" && Number.isInteger(value) && value >= READY_BUFFER_MIN && value <= READY_BUFFER_MAX ? value : READY_BUFFER_DEFAULT;
/** The countdown when no item has a "Ready in" time (owner, Dec 24): the whole time of the order, so the extra minutes are not added.
 * 15 unless the owner saved another, 1 to 120; 0 is the owner's off. */
export const DEFAULT_READY_MINUTES = 15;
export const DEFAULT_READY_MIN = 1;
export const DEFAULT_READY_MAX = 120;
export const DEFAULT_READY_OFF = 0;
export const defaultReadyOrDefault = (value: unknown): number =>
  typeof value === "number" && Number.isInteger(value) && value >= DEFAULT_READY_OFF && value <= DEFAULT_READY_MAX ? value : DEFAULT_READY_MINUTES;
/** Minutes from the confirm to "should be ready": the longest item time plus the owner's minutes, or the default time when no item
 * has one; null when that default is off, so the guest gets no countdown. */
export const readyInMinutes = (longestItem: number | null, buffer: unknown, untimed: unknown): number | null =>
  longestItem ? longestItem + readyBufferOrDefault(buffer) : defaultReadyOrDefault(untimed) || null;

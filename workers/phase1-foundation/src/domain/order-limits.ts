// Owns the limits of the owner's two guest-order guard settings (owner rule 2026-12-13: a limit that only affects the cafe
// has a default the owner can change): orders one table can have waiting at once, and minutes before the same phone can
// send another order. Pure: no storage, no clock. The guard is domain/pager-order-guard.ts; persistence is
// domain/late-order-settings.ts (table business_counter_settings, migration 0036, same bounds in its CHECKs); the owner
// app's form imports these bounds.

/** Orders one table can have waiting at once, while the owner never saved a value. */
export const TABLE_WAITING_DEFAULT = 3;
export const TABLE_WAITING_MIN = 1;
export const TABLE_WAITING_MAX = 20;
/** Minutes before the same phone can send another order, while the owner never saved a value. 0 means no wait. */
export const PHONE_GAP_DEFAULT = 2;
export const PHONE_GAP_MIN = 0;
export const PHONE_GAP_MAX = 30;

export type OrderLimits = { tableWaitingMax: number; phoneGapMinutes: number };

const wholeWithin = (value: unknown, min: number, max: number): number | null =>
  typeof value === "number" && Number.isInteger(value) && value >= min && value <= max ? value : null;

/** The owner's value when it is a whole number from 1 to 20; anything else is null. */
export const parseTableWaitingMax = (value: unknown): number | null => wholeWithin(value, TABLE_WAITING_MIN, TABLE_WAITING_MAX);
/** The owner's value when it is a whole number from 0 to 30; anything else is null. */
export const parsePhoneGapMinutes = (value: unknown): number | null => wholeWithin(value, PHONE_GAP_MIN, PHONE_GAP_MAX);

/** The business's limits, each falling back to its default when missing or invalid (no row yet, a NULL from a LEFT JOIN). */
export function orderLimitsOrDefault(value?: { tableWaitingMax?: unknown; phoneGapMinutes?: unknown } | null): OrderLimits {
  return {
    tableWaitingMax: parseTableWaitingMax(value?.tableWaitingMax) ?? TABLE_WAITING_DEFAULT,
    phoneGapMinutes: parsePhoneGapMinutes(value?.phoneGapMinutes) ?? PHONE_GAP_DEFAULT,
  };
}

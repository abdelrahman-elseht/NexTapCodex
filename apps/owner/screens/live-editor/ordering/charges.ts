// Owns the changes the ordering screens make to the page's stored charges (profile `orderCharges`, per order type, as
// domain/order-charges.ts reads them). Each change touches only what the owner changed, so a saved tax, service or fee is
// never rewritten by opening a screen or changing another value. Excludes the totals (calculateOrderCharges) and saving.
import type { OrderCharges } from "@/workers/phase1-foundation/src/domain/order-charges";
import { readHundredths } from "@/apps/owner/number-text";

export type Mode = "onsite" | "delivery" | "pickup";
export const MODES: Mode[] = ["delivery", "onsite", "pickup"];
export type ServiceForm = "percent" | "flat";

const MAX_AMOUNT_MINOR = 100_000_000;

/** A typed percent: undefined for no charge (empty or 0), null when it is not a percent up to 100. */
export function typedPercent(text: string): number | undefined | null {
  const value = readHundredths(text);
  return value === null || value === 0 ? undefined : value !== undefined && value <= 10_000 ? value / 100 : null;
}

/** A typed amount in the page currency as minor units, with the same rules as typedPercent. */
export function typedAmount(text: string): number | undefined | null {
  const value = readHundredths(text);
  return value === null || value === 0 ? undefined : value !== undefined && value <= MAX_AMOUNT_MINOR ? value : null;
}

/** Sets or removes one field of one order type; an order type with nothing left is dropped. */
function put(charges: OrderCharges, mode: Mode, field: "taxPercent" | "servicePercent" | "serviceFeeMinor" | "deliveryFeeMinor", value: number | undefined): OrderCharges {
  const own: Record<string, number> = { ...(charges[mode] as Record<string, number> | undefined) };
  if (value === undefined) delete own[field];
  else own[field] = value;
  const next: Record<string, unknown> = { ...charges };
  if (Object.keys(own).length) next[mode] = own;
  else delete next[mode];
  return next as OrderCharges;
}

export const setDeliveryFee = (charges: OrderCharges, minor: number | undefined) => put(charges, "delivery", "deliveryFeeMinor", minor);

/** The table service as stored: a percent of the order or a flat amount, never both. */
export function serviceOf(charges: OrderCharges): { form: ServiceForm; value: number } | null {
  const flat = charges.onsite?.serviceFeeMinor, percent = charges.onsite?.servicePercent;
  if (flat !== undefined) return { form: "flat", value: flat };
  return percent === undefined ? null : { form: "percent", value: percent };
}

export function setService(charges: OrderCharges, form: ServiceForm, value: number | undefined): OrderCharges {
  const cleared = put(put(charges, "onsite", "servicePercent", undefined), "onsite", "serviceFeeMinor", undefined);
  return put(cleared, "onsite", form === "flat" ? "serviceFeeMinor" : "servicePercent", value);
}

/** The order types on the page that add tax. */
export const taxedModes = (charges: OrderCharges, on: readonly Mode[]): Mode[] => MODES.filter((mode) => on.includes(mode) && charges[mode]?.taxPercent !== undefined);

/** The different tax numbers the page's order types hold (a page set up by NexTap staff may hold more than one). */
export const taxNumbers = (charges: OrderCharges, on: readonly Mode[]): number[] => [...new Set(taxedModes(charges, on).map((mode) => charges[mode]!.taxPercent!))];

/** Turns tax on for the order types on the page, or gives the ones already taxed a new number. */
export function setTax(charges: OrderCharges, percent: number, on: readonly Mode[]): OrderCharges {
  const already = taxedModes(charges, on);
  return (already.length ? already : on).reduce((next, mode) => put(next, mode, "taxPercent", percent), charges);
}

/** No tax at all, on any order type. */
export const removeTax = (charges: OrderCharges): OrderCharges => MODES.reduce((next, mode) => put(next, mode, "taxPercent", undefined), charges);

/** Adds or removes tax on one order type; a new one takes the number the others have. */
export function toggleTax(charges: OrderCharges, mode: Mode, on: readonly Mode[]): OrderCharges {
  if (charges[mode]?.taxPercent !== undefined) return put(charges, mode, "taxPercent", undefined);
  const number = taxNumbers(charges, on)[0];
  return number === undefined ? charges : put(charges, mode, "taxPercent", number);
}

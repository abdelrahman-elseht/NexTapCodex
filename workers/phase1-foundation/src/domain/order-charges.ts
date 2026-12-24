// Owns per-page order charge contracts and arithmetic. Amounts are integer minor units; round half up.
// subtotal sums lines; service is either a percent of subtotal or a flat amount (never both); tax rounds (subtotal + service) * percent / 100,
// so a flat on-site service is taxed like a percent one (in Egypt VAT is charged on the service charge too).
// The delivery fee is added untaxed; total = subtotal + service + tax + delivery fee.
import { DomainError } from "./errors";

export type OrderCharges = {
  onsite?: { taxPercent?: number; servicePercent?: number; serviceFeeMinor?: number };
  delivery?: { taxPercent?: number; deliveryFeeMinor?: number };
  pickup?: { taxPercent?: number };
};

const FLAT_AMOUNT_MAX_MINOR = 100_000_000;

/** At most two decimals. 1.1 * 100 is 110.00000000000001, so the product is compared with a tolerance, not exactly. */
export const hasTwoDecimals = (value: number) => Math.abs(Math.round(value * 100) - value * 100) < 1e-6;

export function validateOrderCharges(value: unknown): asserts value is OrderCharges | undefined {
  if (value === undefined) return;
  const fail = () => { throw new DomainError("invalid_request", 400); };
  if (!value || typeof value !== "object" || Array.isArray(value)) return fail();
  const record = value as Record<string, unknown>;
  if (Object.keys(record).some((key) => !["onsite", "delivery", "pickup"].includes(key))) return fail();
  for (const [mode, allowed] of Object.entries({ onsite: ["taxPercent", "servicePercent", "serviceFeeMinor"], delivery: ["taxPercent", "deliveryFeeMinor"], pickup: ["taxPercent"] })) {
    const settings = record[mode];
    if (settings === undefined) continue;
    if (!settings || typeof settings !== "object" || Array.isArray(settings)) return fail();
    const charges = settings as Record<string, unknown>;
    if (Object.keys(charges).some((key) => !allowed.includes(key))) return fail();
    // the owner picks one service form per order type: a percent or a flat amount
    if (charges.servicePercent !== undefined && charges.serviceFeeMinor !== undefined) return fail();
    for (const [key, amount] of Object.entries(charges)) {
      if (key === "deliveryFeeMinor" || key === "serviceFeeMinor") {
        if (!Number.isInteger(amount) || (amount as number) <= 0 || (amount as number) > FLAT_AMOUNT_MAX_MINOR) return fail();
      } else if (typeof amount !== "number" || !Number.isFinite(amount) || amount <= 0 || amount > 100 || !hasTwoDecimals(amount)) return fail();
    }
  }
}

export function calculateOrderCharges(lines: readonly { amountMinor: number; quantity?: number }[], charges: { taxPercent?: number; servicePercent?: number; serviceFeeMinor?: number; deliveryFeeMinor?: number } = {}) {
  const subtotalMinor = lines.reduce((sum, line) => sum + line.amountMinor * (line.quantity ?? 1), 0);
  const round = (amount: number) => Math.floor(amount + 0.5);
  const percentServiceMinor = charges.servicePercent ? round(subtotalMinor * charges.servicePercent / 100) : 0;
  const serviceMinor = charges.servicePercent ? percentServiceMinor : (charges.serviceFeeMinor ?? 0);
  const taxMinor = charges.taxPercent ? round((subtotalMinor + serviceMinor) * charges.taxPercent / 100) : 0;
  const deliveryFeeMinor = charges.deliveryFeeMinor ?? 0;
  return { subtotalMinor, serviceMinor, taxMinor, deliveryFeeMinor, totalMinor: subtotalMinor + serviceMinor + taxMinor + deliveryFeeMinor };
}

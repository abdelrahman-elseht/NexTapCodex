// Owns per-page order charge contracts and arithmetic. Amounts are integer minor units; round half up.
// subtotal sums lines; service rounds subtotal*percent/100; tax rounds (subtotal+service)*percent/100;
// delivery fee is added untaxed; total = subtotal + service + tax + fee.
import { DomainError } from "./errors";

export type OrderCharges = {
  onsite?: { taxPercent?: number; servicePercent?: number };
  delivery?: { taxPercent?: number; deliveryFeeMinor?: number };
  pickup?: { taxPercent?: number };
};

export function validateOrderCharges(value: unknown): asserts value is OrderCharges | undefined {
  if (value === undefined) return;
  const fail = () => { throw new DomainError("invalid_request", 400); };
  if (!value || typeof value !== "object" || Array.isArray(value)) return fail();
  const record = value as Record<string, unknown>;
  if (Object.keys(record).some((key) => !["onsite", "delivery", "pickup"].includes(key))) return fail();
  for (const [mode, allowed] of Object.entries({ onsite: ["taxPercent", "servicePercent"], delivery: ["taxPercent", "deliveryFeeMinor"], pickup: ["taxPercent"] })) {
    const settings = record[mode];
    if (settings === undefined) continue;
    if (!settings || typeof settings !== "object" || Array.isArray(settings)) return fail();
    const charges = settings as Record<string, unknown>;
    if (Object.keys(charges).some((key) => !allowed.includes(key))) return fail();
    for (const [key, amount] of Object.entries(charges)) {
      if (key === "deliveryFeeMinor") {
        if (!Number.isInteger(amount) || (amount as number) <= 0 || (amount as number) > 100_000_000) return fail();
      } else if (typeof amount !== "number" || !Number.isFinite(amount) || amount <= 0 || amount > 100 || Math.round(amount * 100) !== amount * 100) return fail();
    }
  }
}

export function calculateOrderCharges(lines: readonly { amountMinor: number; quantity?: number }[], charges: { taxPercent?: number; servicePercent?: number; deliveryFeeMinor?: number } = {}) {
  const subtotalMinor = lines.reduce((sum, line) => sum + line.amountMinor * (line.quantity ?? 1), 0);
  const round = (amount: number) => Math.floor(amount + 0.5);
  const serviceMinor = charges.servicePercent ? round(subtotalMinor * charges.servicePercent / 100) : 0;
  const taxMinor = charges.taxPercent ? round((subtotalMinor + serviceMinor) * charges.taxPercent / 100) : 0;
  const deliveryFeeMinor = charges.deliveryFeeMinor ?? 0;
  return { subtotalMinor, serviceMinor, taxMinor, deliveryFeeMinor, totalMinor: subtotalMinor + serviceMinor + taxMinor + deliveryFeeMinor };
}

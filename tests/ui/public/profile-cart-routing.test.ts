import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { calculateOrderCharges } from "../../../workers/phase1-foundation/src/domain/order-charges";

const context = createContext({ URL });
runInContext(readFileSync(new URL("../../../workers/phase1-foundation/public/profile-assets/profile-cart-routing.js", import.meta.url), "utf8"), context);
const cartRouting = (context as { profileCartRouting: { quantityAfterStep(current: string, step: string): number; whatsappHandoffUrl(destination: string, message: string): string; calculateOrderCharges(lines: readonly { amountMinor: number; quantity?: number }[], charges?: { taxPercent?: number; servicePercent?: number; serviceFeeMinor?: number; deliveryFeeMinor?: number }): ReturnType<typeof calculateOrderCharges> } }).profileCartRouting;

describe("public cart routing", () => {
  it("increments dialog quantity and prepares the canonical WhatsApp send URL", () => {
    expect(cartRouting.quantityAfterStep("2", "1")).toBe(3);
    expect(cartRouting.whatsappHandoffUrl("https://wa.me/201000000000", "Synthetic item \u00d7 3")).toBe(
      "https://api.whatsapp.com/send?phone=201000000000&text=Synthetic+item+%C3%97+3",
    );
  });
  it("matches domain charge arithmetic for fractional minor-unit results", () => {
    for (const [lines, charges] of [
      [[{ amountMinor: 105, quantity: 3 }], { servicePercent: 12, taxPercent: 14 }],
      [[{ amountMinor: 499 }, { amountMinor: 215, quantity: 2 }], { taxPercent: 14, deliveryFeeMinor: 2500 }],
      [[{ amountMinor: 1 }], { taxPercent: 50 }],
      [[{ amountMinor: 475 }], { taxPercent: 14, serviceFeeMinor: 114 }],
      [[{ amountMinor: 1000 }], {}],
    ] as const) expect(cartRouting.calculateOrderCharges(lines, charges)).toEqual(calculateOrderCharges(lines, charges));
  });
});


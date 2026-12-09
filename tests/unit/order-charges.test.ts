import { describe, expect, it } from "vitest";
import { calculateOrderCharges, validateOrderCharges } from "@/workers/phase1-foundation/src/domain/order-charges";
import { updateSection } from "@/workers/phase1-foundation/src/domain/drafts";

describe("order charges", () => {
  it("calculates combinations using half-up minor-unit rounding", () => {
    expect(calculateOrderCharges([{ amountMinor: 101 }], { servicePercent: 12, taxPercent: 14, deliveryFeeMinor: 25 }))
      .toEqual({ subtotalMinor: 101, serviceMinor: 12, taxMinor: 16, deliveryFeeMinor: 25, totalMinor: 154 });
  });
  it("supports no charges and rejects mode-incompatible charges", () => {
    expect(calculateOrderCharges([{ amountMinor: 500 }])).toMatchObject({ totalMinor: 500 });
    expect(() => validateOrderCharges({ delivery: { servicePercent: 5 } })).toThrow();
    expect(() => validateOrderCharges({ pickup: { deliveryFeeMinor: 20 } })).toThrow();
  });
  it("rejects incompatible charges before the draft API touches storage", async () => {
    await expect(updateSection({} as never, { pageId: "p", businessId: "b", sectionKind: "profile-view",
      content: { orderCharges: { delivery: { servicePercent: 12 } } }, expectedRevision: 1, actorId: "a" }))
      .rejects.toMatchObject({ code: "invalid_request", status: 400 });
  });
});

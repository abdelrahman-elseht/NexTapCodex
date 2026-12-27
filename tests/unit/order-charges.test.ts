import { describe, expect, it } from "vitest";
import { chooseOnsiteService } from "@/apps/shared/order-charges-service";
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

describe("order charges: percent or flat on-site service", () => {
  it("percent service: rounds the service and taxes it with the subtotal", () => {
    expect(calculateOrderCharges([{ amountMinor: 1000 }], { servicePercent: 12, taxPercent: 14 }))
      .toEqual({ subtotalMinor: 1000, serviceMinor: 120, taxMinor: 157, deliveryFeeMinor: 0, totalMinor: 1277 });
  });
  it("flat service: taxes the amount with the subtotal, as VAT applies to the service charge too", () => {
    expect(calculateOrderCharges([{ amountMinor: 1000 }], { serviceFeeMinor: 114, taxPercent: 14 }))
      .toEqual({ subtotalMinor: 1000, serviceMinor: 114, taxMinor: 156, deliveryFeeMinor: 0, totalMinor: 1270 });
  });
  it("dine-in: subtotal 4.75 EGP with 14% tax on it and a flat 1.14 service (5.89) totals 6.71 EGP", () => {
    expect(calculateOrderCharges([{ amountMinor: 475 }], { serviceFeeMinor: 114, taxPercent: 14 })).toMatchObject({ taxMinor: 82, totalMinor: 671 });
  });
  it("no charges: the total is the subtotal", () => {
    expect(calculateOrderCharges([{ amountMinor: 580, quantity: 2 }], {})).toMatchObject({ serviceMinor: 0, taxMinor: 0, totalMinor: 1160 });
  });
  it("rounds half up on percent service and tax", () => {
    expect(calculateOrderCharges([{ amountMinor: 50 }], { servicePercent: 1 })).toMatchObject({ serviceMinor: 1 });
    expect(calculateOrderCharges([{ amountMinor: 49 }], { servicePercent: 1 })).toMatchObject({ serviceMinor: 0 });
    expect(calculateOrderCharges([{ amountMinor: 105 }], { taxPercent: 50 })).toMatchObject({ taxMinor: 53 });
  });
  it("accepts every percent with two decimals and refuses a third", () => {
    const refused: number[] = [];
    for (let hundredths = 1; hundredths <= 10_000; hundredths++) {
      try { validateOrderCharges({ pickup: { taxPercent: hundredths / 100 } }); } catch { refused.push(hundredths / 100); }
    }
    expect(refused).toEqual([]);
    expect(() => validateOrderCharges({ pickup: { taxPercent: 1.105 } })).toThrow();
    expect(() => validateOrderCharges({ pickup: { taxPercent: 14.001 } })).toThrow();
  });

  it("accepts a flat service and rejects a service with both forms or a non-integer amount", () => {
    expect(() => validateOrderCharges({ onsite: { taxPercent: 14, serviceFeeMinor: 114 } })).not.toThrow();
    expect(() => validateOrderCharges({ onsite: { servicePercent: 12 } })).not.toThrow();
    expect(() => validateOrderCharges({ onsite: { servicePercent: 12, serviceFeeMinor: 114 } })).toThrow();
    expect(() => validateOrderCharges({ onsite: { serviceFeeMinor: 0 } })).toThrow();
    expect(() => validateOrderCharges({ onsite: { serviceFeeMinor: 1.5 } })).toThrow();
    expect(() => validateOrderCharges({ delivery: { serviceFeeMinor: 114 } })).toThrow();
  });
});

describe("order charges: on-site service choice", () => {
  it("enabling flat service clears the percent, and enabling percent clears the flat amount", () => {
    expect(chooseOnsiteService({ taxPercent: 14, servicePercent: 12 }, "serviceFeeMinor", 1000)).toEqual({ taxPercent: 14, serviceFeeMinor: 1000 });
    expect(chooseOnsiteService({ taxPercent: 14, serviceFeeMinor: 1000 }, "servicePercent", 12)).toEqual({ taxPercent: 14, servicePercent: 12 });
  });
  it("clearing the chosen service keeps the other charges", () => {
    expect(chooseOnsiteService({ taxPercent: 14, serviceFeeMinor: 1000 }, "serviceFeeMinor", undefined)).toEqual({ taxPercent: 14 });
  });
  it("every switched result passes the Worker validator", () => {
    const flat = chooseOnsiteService({ taxPercent: 14, servicePercent: 12 }, "serviceFeeMinor", 1000);
    const percent = chooseOnsiteService(flat, "servicePercent", 12);
    expect(() => validateOrderCharges({ onsite: flat })).not.toThrow();
    expect(() => validateOrderCharges({ onsite: percent })).not.toThrow();
  });
});

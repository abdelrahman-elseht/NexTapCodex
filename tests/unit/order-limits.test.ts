// Covers the owner's guest-order limits (workers/phase1-foundation/src/domain/order-limits.ts): defaults, bounds, and the
// fallback for a missing or invalid stored value; and that the owner form's words exist in English and Arabic.
import { describe, expect, it } from "vitest";
import { orderLimitsOrDefault, parsePhoneGapMinutes, parseTableWaitingMax, PHONE_GAP_DEFAULT, TABLE_WAITING_DEFAULT }
  from "../../workers/phase1-foundation/src/domain/order-limits";
import { ringCopy } from "../../apps/owner/counter-ring/copy";

describe("guest order limits", () => {
  it("defaults to 3 waiting orders per table and 2 minutes between orders from one phone", () => {
    expect(TABLE_WAITING_DEFAULT).toBe(3);
    expect(PHONE_GAP_DEFAULT).toBe(2);
    expect(orderLimitsOrDefault(undefined)).toEqual({ tableWaitingMax: 3, phoneGapMinutes: 2 });
    expect(orderLimitsOrDefault({ tableWaitingMax: null, phoneGapMinutes: null })).toEqual({ tableWaitingMax: 3, phoneGapMinutes: 2 });
  });

  it("keeps whole numbers within 1 to 20 waiting orders and 0 to 30 minutes, and nothing else", () => {
    for (const ok of [1, 7, 20]) expect(parseTableWaitingMax(ok)).toBe(ok);
    for (const bad of [0, 21, -1, 2.5, "3", null, Number.NaN]) expect(parseTableWaitingMax(bad)).toBeNull();
    for (const ok of [0, 5, 30]) expect(parsePhoneGapMinutes(ok)).toBe(ok);
    for (const bad of [-1, 31, 1.5, "2", null, Number.NaN]) expect(parsePhoneGapMinutes(bad)).toBeNull();
    expect(orderLimitsOrDefault({ tableWaitingMax: 8, phoneGapMinutes: 0 })).toEqual({ tableWaitingMax: 8, phoneGapMinutes: 0 });
    expect(orderLimitsOrDefault({ tableWaitingMax: 99, phoneGapMinutes: 0 })).toEqual({ tableWaitingMax: 3, phoneGapMinutes: 0 });
  });

  it("has the owner form's words, with units, in English and Arabic", () => {
    const keys = ["limitsTitle", "tableWaitingTitle", "tableWaitingHelp", "tableWaitingUnit", "tableWaitingInvalid", "phoneGapTitle",
      "phoneGapHelp", "phoneGapUnit", "phoneGapInvalid", "limitsSave", "limitsSaved"] as const;
    for (const locale of ["en", "ar"] as const) for (const key of keys) { const words = ringCopy[locale][key]; expect((typeof words === "string" ? words : words(5)).length).toBeGreaterThan(0); }
    expect(ringCopy.en.tableWaitingUnit).toBe("orders");
    expect(ringCopy.ar.tableWaitingUnit).toBe("طلبات");
    expect(ringCopy.en.phoneGapUnit()).toBe("minutes");
    expect(ringCopy.ar.phoneGapUnit(15)).toBe("دقيقة");
  });
});

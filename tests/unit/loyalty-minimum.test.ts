// Owns the loyalty minimum's rule (workers/phase1-foundation/src/domain/loyalty-minimum.ts) and the owner app's amounts
// (apps/owner/screens/loyalty-minimum.ts): off at 0, a known total wins over staff's word, no total needs staff to
// confirm, and the typed amount to and from minor units (Arabic digits and decimal comma too).
import { describe, expect, it } from "vitest";
import { requireMinimum } from "../../workers/phase1-foundation/src/domain/loyalty-minimum";
import { amountText, minimumRefusal, minorFromTyped, typedFromMinor } from "../../apps/owner/screens/loyalty-minimum";

describe("loyalty minimum", () => {
  it("is off at 0, checks a known total on its own, and asks staff when there is none", () => {
    expect(() => requireMinimum({ minOrderMinor: 0 }, null, undefined)).not.toThrow();
    expect(() => requireMinimum({ minOrderMinor: 15_000 }, 15_000, undefined)).not.toThrow();
    expect(() => requireMinimum({ minOrderMinor: 15_000 }, 14_999, true)).toThrow(expect.objectContaining({ code: "below_minimum", status: 409,
      details: { minimumMinor: 15_000, totalMinor: 14_999 } }));
    expect(() => requireMinimum({ minOrderMinor: 15_000 }, null, undefined)).toThrow(expect.objectContaining({ code: "minimum_confirm_required",
      details: { minimumMinor: 15_000 } }));
    expect(() => requireMinimum({ minOrderMinor: 15_000 }, null, true)).not.toThrow();
  });

  it("reads the owner's typed amount in minor units and shows it back", () => {
    expect(minorFromTyped("")).toBe(0);
    expect(minorFromTyped("150")).toBe(15_000);
    expect(minorFromTyped("150.5")).toBe(15_050);
    expect(minorFromTyped("١٥٠٫٥٠")).toBe(15_050);
    expect(minorFromTyped("1000000")).toBe(100_000_000);
    expect(minorFromTyped("1000000.01")).toBeNull();
    expect(minorFromTyped("1.234")).toBeNull();
    expect(minorFromTyped("abc")).toBeNull();
    expect(typedFromMinor(15_000)).toBe("150");
    expect(typedFromMinor(15_050)).toBe("150.50");
    expect(amountText(15_000, false)).toBe("150");
    expect(amountText(15_050, true)).toBe("١٥٠٫٥");
  });

  it("words the two refusals for staff", () => {
    expect(minimumRefusal("below_minimum", { minimumMinor: 15_000, totalMinor: 12_000 }, false))
      .toBe("This order (120) is under the minimum for a stamp (150), so no stamp is given.");
    expect(minimumRefusal("minimum_confirm_required", { minimumMinor: 15_000 }, true)).toContain("١٥٠");
    expect(minimumRefusal("too_soon", {}, false)).toBeNull();
  });
});

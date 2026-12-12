// Covers how the Loyalty stamps screen reads typed numbers and PINs before saving: leading zeros, Arabic digits,
// ranges and the 4 to 6 digit PIN. Excludes the screen's layout and server rules, which the Worker tests own.
import { describe, expect, it } from "vitest";
import { pinOk, wholeIn } from "@/apps/owner/screens/loyalty";

describe("loyalty settings input", () => {
  it("reads 01 as 1 and Arabic digits as Western ones", () => {
    expect(wholeIn("01", [1, 20])).toBe(1);
    expect(wholeIn(" ٠٨ ", [2, 20])).toBe(8);
    expect(wholeIn("۱۲", [2, 20])).toBe(12);
  });

  it("refuses a free item every visit, empty boxes, decimals and out-of-range values", () => {
    expect(wholeIn("1", [2, 20])).toBeNull();
    expect(wholeIn("01", [2, 20])).toBeNull();
    expect(wholeIn("", [0, 1440])).toBeNull();
    expect(wholeIn("2.5", [2, 20])).toBeNull();
    expect(wholeIn("21", [2, 20])).toBeNull();
    expect(wholeIn("0", [0, 1440])).toBe(0);
  });

  it("accepts PINs of 4 to 6 digits only, Arabic digits included", () => {
    expect(pinOk("1234")).toBe(true);
    expect(pinOk("١٢٣٤٥٦")).toBe(true);
    expect(pinOk("123")).toBe(false);
    expect(pinOk("1234567")).toBe(false);
    expect(pinOk("12a4")).toBe(false);
  });
});

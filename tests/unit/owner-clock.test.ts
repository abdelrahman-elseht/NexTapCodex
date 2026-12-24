import { describe, expect, it } from "vitest";
import { clockTime, dateClockTime, wallTime } from "../../apps/shared/clock";

describe("times on the owner and cashier screens", () => {
  it("are 12 hours with AM and PM, noon and midnight as 12", () => {
    expect(clockTime("2026-12-22T20:05:00Z", "en", "UTC")).toBe("8:05 PM");
    expect(clockTime("2026-12-22T00:00:00Z", "en", "UTC")).toBe("12:00 AM");
    expect(dateClockTime("2026-12-22T12:00:00Z", "en", { day: "numeric", month: "short" }, "UTC")).toBe("22 Dec, 12:00 PM");
    expect([wallTime("00:30", "en"), wallTime("12:00", "en"), wallTime("23:59", "en")]).toEqual(["12:30 AM", "12:00 PM", "11:59 PM"]);
  });

  it("use ص and م in Arabic", () => {
    expect(clockTime("2026-12-22T08:00:00Z", "ar", "UTC")).toContain("ص");
    expect(clockTime("2026-12-22T20:00:00Z", "ar", "UTC")).toContain("م");
    expect([wallTime("09:00", "ar"), wallTime("21:00", "ar")]).toEqual(["9:00 ص", "9:00 م"]);
  });
});

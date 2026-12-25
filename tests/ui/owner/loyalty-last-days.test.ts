import { describe, expect, it } from "vitest";
import { fourteenDays } from "../../../apps/owner/screens/loyalty-parts/last-days";

const day = (date: string, stamps: number) => ({ day: date, stamps, rewards: 0, undone: 0 });

describe("the last 14 days on the Loyalty page", () => {
  it("lists every day, newest first, with 0 on a day with no stamps", () => {
    const list = fourteenDays("2026-12-12", [day("2026-12-25", 6), day("2026-12-18", 12)]);
    expect(list).toHaveLength(14);
    expect(list[0]).toEqual(day("2026-12-25", 6));
    expect(list[1]).toEqual(day("2026-12-24", 0));
    expect(list[7]).toEqual(day("2026-12-18", 12));
    expect(list[13]).toEqual(day("2026-12-12", 0));
  });

  it("crosses a month and a year", () => {
    const list = fourteenDays("2026-12-25", []);
    expect(list[0]!.day).toBe("2027-01-07");
    expect(list[13]!.day).toBe("2026-12-25");
  });
});

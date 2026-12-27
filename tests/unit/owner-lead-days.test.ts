import { describe, expect, it } from "vitest";
import { earliestLeadDay, leadDaysProblem } from "@/apps/owner/screens/leads";

// The Worker lists sign-ups from 7 days before the café's today, seven days at most (routes/owner.ts).
describe("the Wi-Fi sign-ups days", () => {
  it("names the earliest day the Worker takes", () => {
    expect(earliestLeadDay("2027-01-03")).toBe("2026-12-27");
    expect(leadDaysProblem("2026-12-27", "2027-01-02", "2027-01-03", "en")).toBe("");
    expect(leadDaysProblem("2026-12-28", "2027-01-03", "2027-01-03", "en")).toBe("");
  });

  it("says what is wrong before anything is asked of the Worker", () => {
    expect(leadDaysProblem("2026-12-01", "2026-12-07", "2027-01-03", "en")).toBe("Only the last 7 days can be picked: from 27 Dec to today.");
    expect(leadDaysProblem("2026-12-01", "2026-12-07", "2027-01-03", "ar")).toContain("من 27 ديسمبر");
    expect(leadDaysProblem("2027-01-03", "2027-01-01", "2027-01-03", "en")).toBe("Choose a start date on or before the end date.");
    expect(leadDaysProblem("2026-12-27", "2027-01-03", "2027-01-03", "en")).toBe("Pick up to seven days.");
  });
});

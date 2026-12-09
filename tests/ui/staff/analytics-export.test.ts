import { describe, expect, it } from "vitest";
import { buildAnalyticsCsv } from "@/apps/staff/features/analytics-export";

describe("staff local analytics export", () => {
  it("exports the selected local daily action aggregates with explicit UTC headings", () => {
    expect(buildAnalyticsCsv([
      { utcDay: "2026-12-01", whatsapp: 2, phone: 0, directions: 1 },
      { utcDay: "2026-12-02", whatsapp: 0, phone: 4, directions: 0 },
    ])).toBe('"UTC day","WhatsApp","Phone","Directions"\r\n"2026-12-01","2","0","1"\r\n"2026-12-02","0","4","0"\r\n');
  });

  it("rejects malformed dates and counts instead of exporting ambiguous values", () => {
    expect(() => buildAnalyticsCsv([{ utcDay: "2026-02-30", whatsapp: 0, phone: 0, directions: 0 }])).toThrow("UTC calendar day");
    expect(() => buildAnalyticsCsv([{ utcDay: "2026-12-01", whatsapp: -1, phone: 0, directions: 0 }])).toThrow("non-negative safe integers");
  });
});

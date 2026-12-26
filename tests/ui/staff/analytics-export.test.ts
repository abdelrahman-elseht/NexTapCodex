import { describe, expect, it } from "vitest";
import { buildAnalyticsCsv, formatDay, lastDaysRange, tapColumns } from "@/apps/staff/features/analytics-export";

const days = [
  { day: "2026-12-01", counts: [{ key: "action:whatsapp", count: 2 }, { key: "product:p1", count: 1 }] },
  { day: "2026-12-02", counts: [{ key: "action:phone", count: 4 }, { key: "product:gone", count: 1 }] },
];
const options = { groups: [{ options: [
  { id: "phone", kind: "action", label: { en: "Phone", ar: "هاتف" } },
  { id: "whatsapp", kind: "action", label: { en: "WhatsApp", ar: "واتساب" } },
  { id: "p1", kind: "product", label: { en: "Menu item", ar: "صنف" }, title: { en: "=Latte", ar: "لاتيه" } },
] }] };

describe("staff tap report export", () => {
  it("has a day per row and a column per tapped button or item, most tapped first, with safe names", () => {
    const columns = tapColumns(days, options, "en");
    expect(columns.map((column) => column.name)).toEqual(["Phone", "WhatsApp", "=Latte", "Deleted or hidden item"]);
    expect(buildAnalyticsCsv(days, columns, "en")).toBe('\uFEFF"Day","Phone","WhatsApp","\'=Latte","Deleted or hidden item"\r\n'
      + '"2026-12-01","0","2","1","0"\r\n"2026-12-02","4","0","0","1"\r\n');
  });

  it("uses Arabic names, and plain words when the names could not be read", () => {
    expect(buildAnalyticsCsv(days, tapColumns(days, options, "ar"), "ar")).toContain('"اليوم","هاتف","واتساب","لاتيه","صنف محذوف أو مخفي"');
    expect(tapColumns(days, null, "en").map((column) => column.name)).toEqual(["Button (name not loaded)", "Button (name not loaded)", "Item (name not loaded)", "Item (name not loaded)"]);
    // the names were read and these are not among them: they have left the page
    expect(tapColumns(days, { groups: [] }, "ar").map((column) => column.name)).toEqual(["زر محذوف", "زر محذوف", "صنف محذوف أو مخفي", "صنف محذوف أو مخفي"]);
  });

  it("shows days as readable dates and fills in the last 7 days of the café's calendar", () => {
    expect(formatDay("2026-12-01", "en")).toBe("Dec 1, 2026");
    expect(formatDay("2026-12-01", "ar")).not.toContain("2026-12-01");
    // 23:30 UTC is already the next day in Cairo
    expect(lastDaysRange(new Date("2026-12-12T23:30:00Z"))).toEqual({ from: "2026-12-07", through: "2026-12-13" });
    expect(lastDaysRange(new Date("2026-03-02T01:00:00Z"))).toEqual({ from: "2026-02-24", through: "2026-03-02" });
  });
});

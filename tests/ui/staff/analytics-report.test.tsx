import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { TapReportView } from "@/apps/staff/features/screens/operations/analytics";
import type { StaffTapReport } from "@/apps/staff/features/staff-api";

const names = { groups: [{ options: [{ id: "whatsapp", kind: "action", label: { en: "WhatsApp", ar: "واتساب" } }] }] };
const view = (report: StaffTapReport, locale: "en" | "ar" = "en") => renderToStaticMarkup(<TapReportView report={report} names={names} locale={locale} onExport={() => undefined} />);
const available = { timeZone: "Africa/Cairo", status: "available" as const, countedThrough: "2026-12-02" };

describe("the staff's tap report", () => {
  it("lists each day's taps by name, says how far it is counted, and offers the CSV", () => {
    const markup = view({ ...available, days: [{ day: "2026-12-01", counts: [{ key: "action:whatsapp", count: 82 }] }] });
    expect(markup).toContain("Dec 1, 2026");
    expect(markup).toContain("<bdi>WhatsApp</bdi>: 82");
    expect(markup).toContain("Counted through Dec 2, 2026.");
    expect(markup).toContain("Export CSV");
  });

  it("says there are none, with no CSV, for an empty range", () => {
    const markup = view({ ...available, days: [] });
    expect(markup).toContain("No profile actions");
    expect(markup).not.toContain("Export CSV");
  });

  it("says tap counts come with Pro, with no numbers or CSV", () => {
    const report: StaffTapReport = { timeZone: "Africa/Cairo", status: "not_in_plan", requiredTier: 1, requiredPro: true };
    expect(view(report)).toContain("Comes with Pro");
    expect(view(report)).not.toContain("tier 1");
    expect(view(report, "ar")).toContain("متوفر مع Pro");
    expect(view(report)).not.toContain("Export CSV");
  });
});

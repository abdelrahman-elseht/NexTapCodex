// Covers the owner app's "Choose what to keep" card (owner, Dec 16, Job 8 item 9): it shows only while the business is over
// its plan's staff limits, offers a choice only for the lists over the limit, and says removed items do not come back.
// Server rules: tests/integration/phase1-loyalty-counter.test.ts.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { KeepWithinPlanView } from "@/apps/owner/keep-within-plan";
import type { StaffOverPlan } from "@/workers/phase1-foundation/src/domain/staff-plan-keep";

const item = (id: string, label: string | null) => ({ id, label, createdAt: "2026-12-01T09:00:00Z" });
const render = (staff: StaffOverPlan, locale: "en" | "ar" = "en") =>
  renderToStaticMarkup(createElement(KeepWithinPlanView, { staff, locale, busy: false, error: null, onConfirm: () => undefined }));

describe("Choose what to keep card", () => {
  it("shows nothing while the business is within its plan", () => {
    expect(render({ over: false, counterPhones: [item("l1", "Front")], cashiers: [item("c1", "Mona")], managers: [item("m1", "Omar")], devices: [] })).toBe("");
  });

  it("lists only the lists over the plan, with the oldest picked, and warns before removing", () => {
    const html = render({ over: true, counterPhones: [item("l1", "Front"), item("l2", "Bar"), item("l3", null)], cashiers: [item("c1", "Mona")],
      managers: [item("m1", "Omar"), item("m2", "Hany")], devices: [item("d1", null)] });
    expect(html).toContain("Choose what to keep");
    for (const shown of ["Counter phone", "Manager", "Front", "Bar", "Omar", "Hany"]) expect(html).toContain(shown);
    // the cashier and the connected phone are within the plan: no choice for them
    expect(html).not.toContain("Mona");
    expect(html).not.toContain("Connected phone");
    expect(html.match(/type="radio"/g)).toHaveLength(5);
    expect(html.match(/checked=""/g)).toHaveLength(2);
    // the first (oldest) phone is the one picked
    expect(html.indexOf('checked=""')).toBeLessThan(html.indexOf("Front"));
    expect(html.indexOf("Front")).toBeLessThan(html.indexOf("Bar"));
    expect(html).toContain("If you move back to tier 4, they do not come back");
  });

  it("has Arabic copy", () => {
    const html = render({ over: true, counterPhones: [], cashiers: [item("c1", "Mona"), item("c2", "Sara")], managers: [], devices: [] }, "ar");
    expect(html).toContain("اختر ما تحتفظ به");
    expect(html).toContain("لو رجعت إلى الباقة ٤ لن يعود");
  });
});

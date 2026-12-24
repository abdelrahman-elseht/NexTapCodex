import { createElement } from "react";
import { describe, expect, it } from "vitest";
import { StampHelp, waitText } from "../../apps/owner/screens/counter/stamp-help";

describe("cashier mode's How stamps work note", () => {
  it("starts closed and tells the cashier what to check, the undo window and the program's gap between stamps", async () => {
    const { renderToStaticMarkup } = await import("react-dom/server");
    const html = renderToStaticMarkup(createElement(StampHelp, { ar: false, cooldownMinutes: 30, undoMinutes: 10 }));
    expect(html).toMatch(/^<details[^>]*>/);
    expect(html).not.toContain(" open");
    for (const part of ["How stamps work", "Confirm order adds the stamp by itself", "matches the customer&#x27;s WhatsApp chat", "within 10 minutes", "every 30 minutes", "Clearing any phone loses nothing"]) expect(html).toContain(part);
    expect(renderToStaticMarkup(createElement(StampHelp, { ar: false, cooldownMinutes: 0, undoMinutes: 10 }))).not.toContain("every 0 minutes");
    const arabic = renderToStaticMarkup(createElement(StampHelp, { ar: true, cooldownMinutes: 30, undoMinutes: 10 }));
    for (const part of ["كيف تعمل الأختام", "خلال 10 دقائق", "كل 30 دقيقة"]) expect(arabic).toContain(part);
  });

  it("shows the owner's undo window and a long gap in hours or days", async () => {
    const { renderToStaticMarkup } = await import("react-dom/server");
    const html = renderToStaticMarkup(createElement(StampHelp, { ar: false, cooldownMinutes: 2880, undoMinutes: 60 }));
    expect(html).toContain("within 1 hour.");
    expect(html).toContain("every 2 days,");
    expect(waitText(90, false)).toBe("90 minutes");
    expect(waitText(1, false)).toBe("1 minute");
    expect(waitText(120, true)).toBe("2 ساعة");
    expect(waitText(300, true)).toBe("5 ساعات");
  });
});

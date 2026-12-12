import { createElement } from "react";
import { describe, expect, it } from "vitest";
import { StampHelp } from "../../apps/owner/screens/counter/stamp-help";

describe("cashier mode's How stamps work note", () => {
  it("starts closed and tells the cashier what to check, the undo window and the program's gap between stamps", async () => {
    const { renderToStaticMarkup } = await import("react-dom/server");
    const html = renderToStaticMarkup(createElement(StampHelp, { ar: false, cooldownMinutes: 30 }));
    expect(html).toMatch(/^<details[^>]*>/);
    expect(html).not.toContain(" open");
    for (const part of ["How stamps work", "matches the guest&#x27;s WhatsApp chat", "within 10 minutes", "every 30 minutes", "Clearing any phone loses nothing"]) expect(html).toContain(part);
    expect(renderToStaticMarkup(createElement(StampHelp, { ar: false, cooldownMinutes: 0 }))).not.toContain("every 0 minutes");
    const arabic = renderToStaticMarkup(createElement(StampHelp, { ar: true, cooldownMinutes: 30 }));
    for (const part of ["كيف تعمل الأختام", "خلال 10 دقائق", "كل 30 دقيقة"]) expect(arabic).toContain(part);
  });
});

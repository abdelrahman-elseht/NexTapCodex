// Covers one row of the owner's on-phone order history: table, delivery and pickup orders, marks and the guest's details.
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import type { ReactElement } from "react";
import { describe, expect, it } from "vitest";
import { OrderRow } from "@/apps/owner/screens/order-history";
import type { KeptOrder } from "@/apps/owner/order-history/store";
import { KeepNotice, noticeText } from "@/apps/owner/order-history/keep-notice";

const at = new Date(2026, 11, 12, 9, 30).getTime();
const order = (extra: Partial<KeptOrder>): KeptOrder => ({ key: "k", pageId: "p", table: "4", name: "Mona", items: [{ q: 2, n: "Latte", o: ["Oat"] }], note: "", truncated: 0, receivedAt: at, ...extra });

const render = (row: ReactElement) => renderToStaticMarkup(<MemoryRouter>{row}</MemoryRouter>);

describe("owner order history row", () => {
  it("shows a table order with its time, items and Done mark", () => {
    const html = render(<OrderRow order={order({ state: "done", note: "No sugar" })} locale="en" />);
    expect(html).toContain("Table 4 · Mona");
    expect(html).toContain("2026-12-12 09:30");
    expect(html).toContain("2× Latte — Oat");
    expect(html).toContain("Done");
    expect(html).toContain("No sugar");
  });

  it("shows a delivery order's number and address, a Check mark, and Arabic words", () => {
    const html = render(<OrderRow order={order({ table: "", mode: "delivery", phone: "201012345678", details: "12 Nile St", flagged: true, state: "stamped" })} locale="ar" />);
    expect(html).toContain("توصيل · Mona");
    expect(html).toContain('واتساب: <span dir="ltr">201012345678</span>');
    expect(html).toContain('عنوان التوصيل: <span dir="auto">12 Nile St</span>');
    expect(html).toContain("مختوم");
    expect(html).toContain("تحقق");
    expect(html).toContain(">فتح<");
  });

  it("shows delivery instructions apart from the address, and an Open button to bring the order's card back", () => {
    const html = render(<OrderRow order={order({ table: "", mode: "delivery", phone: "201012345678", details: "12 Nile St", building: "Apt 4", instructions: "Gate code 55", note: "No sugar" })} locale="en" />);
    // each part under its own label, in the delivery form's order
    const parts = ["Delivery address: <span dir=\"auto\">12 Nile St", "Building / floor / apartment: <span dir=\"auto\">Apt 4", "Delivery instructions: <span dir=\"auto\">Gate code 55", "Note: <span dir=\"auto\">No sugar"];
    for (const part of parts) expect(html).toContain(part);
    expect(parts.map((part) => html.indexOf(part))).toEqual(parts.map((part) => html.indexOf(part)).sort((a, b) => a - b));
    expect(html).toContain(">Open<");
  });
});

describe("order history safety note", () => {
  const iphoneApp = { device: "iphone", installed: true, browser: "Safari" } as const;
  it("always says the orders live only on this phone, how they can be lost, and the last download", () => {
    const html = renderToStaticMarkup(<KeepNotice locale="en" keep="kept" lastExport="2026-12-11 22:10" where={iphoneApp} />);
    expect(html).toContain("Saved only on this phone");
    expect(html).toContain("removed from the Home Screen");
    expect(html).toContain("Download the CSV regularly");
    expect(html).toContain("Last downloaded on this phone: 2026-12-11 22:10.");
    expect(html).toContain("You can undo that by removing the app from the Home Screen");
    expect(html).not.toContain("role=\"alert\"");
  });

  it("matches the device and browser in use", () => {
    const tab = noticeText("en", { device: "iphone", installed: false, browser: "Safari" }, "kept");
    expect(tab.warning).toContain("Safari tab");
    expect(tab.body).toContain("about a week");
    const samsung = noticeText("en", { device: "android", installed: true, browser: "Samsung Internet" }, "kept");
    expect(samsung.warning).toBeNull();
    expect(samsung.body).toContain("Samsung Internet's site data");
    expect(samsung.body).toContain("share one list");
    expect(samsung.keep).toContain("Samsung Internet's site settings");
    const computer = noticeText("en", { device: "computer", installed: false, browser: "Firefox" }, "not_kept");
    expect(computer.title).toBe("Saved only on this computer");
    expect(computer.body).toContain("private window");
    expect(computer.keep).toContain("This computer didn't promise");
    expect(noticeText("en", null, null)).toMatchObject({ warning: null, keep: null, title: "Saved only on this phone" });
  });

  it("warns in an iPhone Safari tab and says when nothing was downloaded yet, in Arabic", () => {
    const html = renderToStaticMarkup(<KeepNotice locale="ar" keep="not_kept" lastExport={null} where={{ device: "iphone", installed: false, browser: "Safari" }} />);
    expect(html).toContain("تبويب Safari");
    expect(html).toContain("لم يتم التنزيل على هذا الهاتف بعد.");
    expect(html).toContain("محفوظة على هذا الهاتف فقط");
    expect(noticeText("ar", { device: "computer", installed: false, browser: "Chrome" }, "kept").title).toBe("محفوظة على هذا الكمبيوتر فقط");
  });
});

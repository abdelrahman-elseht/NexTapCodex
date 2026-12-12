import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { StaffOrderChargesEditor } from "@/apps/staff/features/order-charges-control";

describe("staff order charges editor", () => {
  it("shows only the allowed charge controls for each mode with English labels", () => {
    const html = renderToStaticMarkup(<StaffOrderChargesEditor locale="en" initial={{}} onSave={vi.fn()} />);
    expect(html).toContain("On-site"); expect(html).toContain("Delivery fee"); expect(html).toContain("Service charge");
    expect(html.match(/Service charge/g)).toHaveLength(1);
    expect(html).toContain("Tax"); expect(html).toContain("Save order charges");
  });
  it("renders Arabic labels", () => {
    const html = renderToStaticMarkup(<StaffOrderChargesEditor locale="ar" initial={{}} onSave={vi.fn()} />);
    expect(html).toContain("رسوم الطلب"); expect(html).toContain("داخل المكان"); expect(html).toContain("رسوم التوصيل");
  });

  it("shows a stored flat service fee in EGP and leaves the percent option off", () => {
    const html = renderToStaticMarkup(<StaffOrderChargesEditor locale="en" initial={{ onsite: { serviceFeeMinor: 1140 } }} onSave={vi.fn()} />);
    expect(html).toContain("Flat service fee");
    expect(html).toMatch(/id="staff-charge-onsite-serviceFeeMinor-enabled" type="checkbox" checked=""/);
    expect(html).not.toMatch(/id="staff-charge-onsite-servicePercent-enabled" type="checkbox" checked=""/);
    expect(html).toContain('value="11.4"');
  });

  it("keeps Save off until a charge changes", () => {
    const html = renderToStaticMarkup(<StaffOrderChargesEditor locale="en" initial={{ onsite: { taxPercent: 14 } }} onSave={vi.fn()} />);
    expect(html).toMatch(/<button[^>]*type="submit"[^>]*disabled=""/);
    expect(html).toContain("Change a charge to save.");
  });
});

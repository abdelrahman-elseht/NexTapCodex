// Covers the per-type extras added on Dec 17 2026: no bottom bar on one-page types, no waiter page without on-site
// orders, the footer word, the booking request for salon and clinic, and the product size chart.
import { describe, expect, it } from "vitest";
import { businessTypeMessages, isBookingType, withBusinessTypeWording } from "../../workers/phase1-foundation/src/domain/business-type-wording";
import { defaultFooterWord, validateProfileLabels } from "../../workers/phase1-foundation/src/domain/profile-labels";
import type { VisitorMessages } from "../../workers/phase1-foundation/src/domain/profile-visitor-settings";
import { getBusinessTypePreset, takesTableOrders } from "../../workers/phase1-foundation/src/domain/profile-presentation";
import { SIZE_CHART_TEMPLATES, validateSizeChart } from "../../workers/phase1-foundation/src/domain/size-chart";
import { siteCartSettings } from "../../workers/phase1-foundation/src/profile-ui/site/site-cart-settings";
import { renderSitePage } from "../../workers/phase1-foundation/src/profile-ui/site/render-site-page";
import { northsideDemoProfile } from "../../workers/phase1-foundation/src/profile-ui/demo-fixtures";

const palette = { primary: "#491024", secondary: "#D7AD58" };
const withPreset = (id: "clinic" | "salon" | "restaurant" | "pharmacy" | "general") => ({ ...northsideDemoProfile, presentation: { preset: getBusinessTypePreset(id)!, palette } });

describe("one-page business types", () => {
  it("hide the bottom bar when there is no catalog and keep it otherwise", () => {
    expect(renderSitePage(withPreset("clinic"))).toContain('<nav hidden class="tabbar"');
    expect(renderSitePage(withPreset("restaurant"))).not.toContain('<nav hidden class="tabbar"');
  });
});

describe("table-only features", () => {
  it("leave the waiter page out of a page without on-site orders and keep it on a restaurant", () => {
    expect(renderSitePage({ ...withPreset("pharmacy"), waiterScan: true })).not.toContain('"waiter":1');
    expect(renderSitePage({ ...withPreset("salon"), waiterScan: true })).not.toContain('"waiter":1');
    expect(renderSitePage({ ...withPreset("restaurant"), waiterScan: true })).toContain('"waiter":1');
  });

  it("keep the waiter page on a general page (every page made before types) although its checkout has no on-site", () => {
    const general = renderSitePage({ ...withPreset("general"), waiterScan: true });
    expect(general).toContain('"waiter":1');
    expect(general).not.toContain('"id":"dine_in"');
    expect(renderSitePage({ ...northsideDemoProfile, waiterScan: true })).toContain('"waiter":1');
  });

  it("leave it out of a restaurant that switched on-site off", () => {
    const restaurant = getBusinessTypePreset("restaurant");
    const noOnsite = { ...restaurant, fulfilmentModes: restaurant.fulfilmentModes.filter((mode) => mode !== "dine_in") };
    expect(renderSitePage({ ...northsideDemoProfile, presentation: { preset: noOnsite, palette }, waiterScan: true })).not.toContain('"waiter":1');
  });

  it("follow one rule for the guest page and the owner app", () => {
    expect(takesTableOrders("general", false)).toBe(true);
    expect(takesTableOrders(undefined, false)).toBe(true);
    expect(takesTableOrders("restaurant", true)).toBe(true);
    for (const type of ["restaurant", "pharmacy", "supermarket", "clothing", "salon"]) expect(takesTableOrders(type, false)).toBe(false);
  });
});

describe("footer word", () => {
  it("defaults to the business name, in capitals", () => {
    expect(defaultFooterWord("Dr. Mona Hassan")).toBe("DR. MONA HASSAN");
    expect(defaultFooterWord(" Northside  Coffee ")).toBe("NORTHSIDE COFFEE");
    expect(defaultFooterWord("عيادة د. منى حسن")).toBe("عيادة د. منى حسن");
  });

  it("is an owner label with its own limit", () => {
    expect(() => validateProfileLabels({ labels: { footerWord: "MONA" } })).not.toThrow();
    expect(() => validateProfileLabels({ labels: { footerWord: "A".repeat(13) } })).toThrow();
  });

  it("uses the owner's word on the page", () => {
    const html = renderSitePage({ ...northsideDemoProfile, labels: { footerWord: "Smile" } });
    expect(html).toContain("SMILE");
  });
});

describe("booking request types", () => {
  it("are salon and clinic, and send a booking request through the pickup mode", () => {
    expect(isBookingType("salon")).toBe(true);
    expect(isBookingType("clinic")).toBe(true);
    expect(isBookingType("restaurant")).toBe(false);
    expect(getBusinessTypePreset("salon")!.fulfilmentModes).toEqual(["pickup"]);
    const settings = siteCartSettings(withPreset("salon"));
    expect(settings.booking).toBe(1);
    expect(settings.orderModes.map((mode) => mode.id)).toEqual(["pickup"]);
  });

  it("fill only the visitor messages the owner left blank", () => {
    expect(businessTypeMessages("salon", "ar").pickup).toBe("طلب حجز");
    const model = withBusinessTypeWording({ language: "en", visitorMessages: { pickup: "My own" } as VisitorMessages }, "salon");
    expect(model.visitorMessages?.pickup).toBe("My own");
    expect(model.visitorMessages?.pickupLabel).toBe("Preferred time");
  });
});

describe("size chart", () => {
  it("accepts every ready-made chart", () => {
    for (const template of SIZE_CHART_TEMPLATES) expect(() => validateSizeChart(template.chart)).not.toThrow();
  });

  it("refuses a row with a missing value, markup or an unknown unit", () => {
    const base = SIZE_CHART_TEMPLATES[0]!.chart;
    expect(() => validateSizeChart({ ...base, rows: [{ size: "S", values: ["92"] }] })).toThrow();
    expect(() => validateSizeChart({ ...base, rows: [{ size: "<b>", values: base.rows[0]?.values ?? [] }] })).toThrow();
    expect(() => validateSizeChart({ ...base, unit: "mm" })).toThrow();
  });

  it("refuses control characters, quotes and backslashes in a size or measurement name", () => {
    const base = SIZE_CHART_TEMPLATES[0]!.chart;
    const values = base.rows[0]?.values ?? [];
    for (const bad of ["S\u0000", "S\u001f", "S\u007f", "S\n", "S\t", 'S"', "S`", "S\\"]) {
      expect(() => validateSizeChart({ ...base, rows: [{ size: bad, values }] })).toThrow();
    }
    expect(() => validateSizeChart({ ...base, rows: [{ size: "XL", values }] })).not.toThrow();
  });
});

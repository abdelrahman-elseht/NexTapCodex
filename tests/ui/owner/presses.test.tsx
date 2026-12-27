// Covers "Page presses" (apps/owner/order-history/presses.tsx, docs/specs/ui-refactor/ANALYTICS_SCREEN.md) and where the
// entry stands (destinations.ts).
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { NotInPlan, PressesView, pressRows, type PressesReport } from "@/apps/owner/order-history/presses";
import { offered, pressesInSales } from "@/apps/owner/destinations";
import type { TrackingOptions } from "@/apps/owner/screens/tracking/tracking-model";

const action = (id: string, en: string, ar: string) => ({ id, kind: "action" as const, label: { en, ar } });
const product = (id: string, en: string, ar: string) => ({ id, kind: "product" as const, label: { en, ar }, title: { en, ar } });
const options: TrackingOptions = { enabled: true, requiredTier: 3, groups: [
  { id: "contact", label: { en: "Contact", ar: "التواصل" }, options: [action("whatsapp", "WhatsApp", "واتساب"), action("phone", "Phone", "الهاتف"),
    action("directions", "Directions", "الاتجاهات"), action("reviews", "Reviews", "التقييمات"), action("social:tiktok", "TikTok", "تيك توك")] },
  { id: "products", label: { en: "Catalog items", ar: "منتجات الكتالوج" }, options: [product("p1", "Spanish latte", "سبانش لاتيه"), product("p2", "Iced latte", "آيس لاتيه")] },
] } as TrackingOptions;
const report: PressesReport = { status: "available", countedThrough: "2026-12-11", report: {
  actions: [{ action: "phone", count: 41 }, { action: "whatsapp", count: 82 }, { action: "directions", count: 33 }, { action: "reviews", count: 0 }, { action: "social:tiktok", count: 0 }],
  products: [{ productId: "p2", count: 71 }, { productId: "p1", count: 96 }, { productId: "old", count: 3 }],
} };
const html = (value: PressesReport, locale: "en" | "ar" = "en", names = options) => renderToStaticMarkup(<PressesView presses={pressRows(value, names, locale)} locale={locale} />);
const zero: PressesReport = { status: "available", countedThrough: null, report: { actions: [{ action: "phone", count: 0 }, { action: "whatsapp", count: 0 }], products: [] } };

describe("page presses", () => {
  it("names buttons and items, the most pressed first, and calls what is gone gone", () => {
    const rows = pressRows(report, options, "en");
    expect(rows.buttons.map((row) => [row.name, row.count])).toEqual([["WhatsApp", 82], ["Phone", 41], ["Directions", 33], ["Reviews", 0], ["TikTok", 0]]);
    expect(rows.items.map((row) => [row.name, row.count])).toEqual([["Spanish latte", 96], ["Iced latte", 71], ["Deleted or hidden item", 3]]);
    expect(pressRows({ status: "available", report: { actions: [{ action: "custom:x", count: 1 }] } }, options, "ar").buttons[0]!.name).toBe("زر محذوف");
  });

  it("says the total, what is pressed and opened most, and that neither is a sale", () => {
    const page = html(report);
    for (const words of ["Last 30 days, up to yesterday", "156 presses", "A press is not a call or a sale.", "WhatsApp is pressed most.",
      "Spanish latte is opened most.", "Opened to look. This is not a sale.", "Counted through December 11. Today&#x27;s presses show tomorrow morning."]) expect(page).toContain(words);
  });

  it("shows four buttons and three items, with the rest behind Show all", () => {
    const page = html(report);
    expect(page).toContain("Show all 5");
    expect(page).not.toContain("TikTok");
    expect(page).not.toContain("Show all 3");
  });

  it("writes zero in words, never as a digit that looks like a dot, and claims no winner", () => {
    const page = html(zero, "ar");
    expect(page).toContain("لم يُضغط");
    expect(page).toContain("لا ضغطات بعد");
    expect(page).not.toContain("٠");
    expect(page).not.toContain("الأكثر ضغطًا");
    expect(page).toContain("لم يُفتح أي صنف بعد.");
    expect(html(zero)).toContain("The first numbers show the morning after your first presses.");
  });

  it("calls no button most pressed when two are level, or when the top one is gone", () => {
    const level = { status: "available", report: { actions: [{ action: "phone", count: 4 }, { action: "whatsapp", count: 4 }] } };
    expect(html(level)).not.toContain("is pressed most");
    expect(html({ status: "available", report: { products: [{ productId: "old", count: 9 }] } })).not.toContain("is opened most");
  });

  it("has no items part on a page with no menu", () => {
    const noMenu = { ...options, groups: options.groups.slice(0, 1) };
    expect(html(zero, "en", noMenu)).not.toContain("Items opened");
  });

  it("says which tier counts taps when the plan has no analytics pack", () => {
    expect(renderToStaticMarkup(<NotInPlan tier={3} locale="en" />)).toContain("Tap counts come with tier 3");
  });
});

describe("where page presses stand", () => {
  const member = (...grants: string[]) => new Set(grants);

  it("is a part of Sales, with no menu entry, where Sales can be opened", () => {
    expect(pressesInSales(true, null)).toBe(true);
    expect(offered("analytics", true, null)).toBe(false);
    expect(pressesInSales(true, member("page:edit", "tracking:manage"))).toBe(true);
  });

  it("keeps a menu entry on a page with no orders, and for a member who cannot open Order history", () => {
    expect(offered("analytics", false, null)).toBe(true);
    expect(offered("analytics", true, member("tracking:manage"))).toBe(true);
    expect(pressesInSales(true, member("tracking:manage"))).toBe(false);
  });

  it("is not offered without the right to see analytics", () => {
    expect(pressesInSales(true, member("page:edit"))).toBe(false);
    expect(offered("analytics", false, member("page:edit"))).toBe(false);
  });
});

// Covers how the Loyalty stamps screen reads typed numbers and PINs before saving: leading zeros, Arabic digits,
// ranges and the 4 to 6 digit PIN. Excludes the screen's layout and server rules, which the Worker tests own.
import { describe, expect, it } from "vitest";
import { gapLimits, gapShown, pinOk, wholeIn } from "@/apps/owner/screens/loyalty";
import { readFileSync } from "node:fs";

describe("loyalty settings input", () => {
  it("reads 01 as 1 and Arabic digits as Western ones", () => {
    expect(wholeIn("01", [1, 20])).toBe(1);
    expect(wholeIn(" ٠٨ ", [2, 20])).toBe(8);
    expect(wholeIn("۱۲", [2, 20])).toBe(12);
  });

  it("refuses a free item every visit, empty boxes, decimals and out-of-range values", () => {
    expect(wholeIn("1", [2, 20])).toBeNull();
    expect(wholeIn("01", [2, 20])).toBeNull();
    expect(wholeIn("", [0, 1440])).toBeNull();
    expect(wholeIn("2.5", [2, 20])).toBeNull();
    expect(wholeIn("21", [2, 20])).toBeNull();
    expect(wholeIn("0", [0, 1440])).toBe(0);
  });

  it("accepts PINs of 4 to 6 digits only, Arabic digits included", () => {
    expect(pinOk("1234")).toBe(true);
    expect(pinOk("١٢٣٤٥٦")).toBe(true);
    expect(pinOk("123")).toBe(false);
    expect(pinOk("1234567")).toBe(false);
    expect(pinOk("12a4")).toBe(false);
  });

  it("shows the guest stamp correction flow in English and Arabic", () => {
    const screen = readFileSync("apps/owner/screens/loyalty.tsx", "utf8");
    for (const label of ["Fix a guest's stamps", "تصحيح أختام عميل", "Find", "بحث", "Save", "حفظ", "Confirm change", "تأكيد التغيير", "Saved.", "تم الحفظ.", "Change stamps from", "تغيير الأختام من"]) {
      expect(screen).toContain(label);
    }
    expect(screen).toContain("/loyalty/guest-card");
    expect(screen).toContain("/loyalty/fix-count");
    expect(screen).toContain("fixStamps >= fixCard.stampsNeeded * 10");
  });

  it("lets the owner choose the checkout line: the program's own, their own text in English and Arabic (80 characters each), or none", () => {
    const screen = readFileSync("apps/owner/screens/loyalty.tsx", "utf8");
    for (const label of ["Line under the guest's number at checkout", "السطر تحت رقم العميل عند الطلب", "From my program", "من برنامجي", "My own text", "نص من عندي",
      "No line", "بدون سطر", "Line (English)", "Line (Arabic)", "السطر (بالعربية)", "نستخدم رقمك لهذا الطلب وأختامك فقط."]) {
      expect(screen).toContain(label);
    }
    expect(screen.match(/maxLength=\{80\}/g)).toHaveLength(2);
    // custom text needs both languages before it is saved
    expect(screen).toContain('if (next.lineMode === "custom") { if (!next.lineEn) wrong.lineEn = true; if (!next.lineAr) wrong.lineAr = true; }');
  });
});

describe("stamp gap units", () => {
  it("shows whole days as days, whole hours as hours and anything else as minutes", () => {
    expect(gapShown(2880)).toEqual({ unit: "d", text: "2" });
    expect(gapShown(1440)).toEqual({ unit: "d", text: "1" });
    expect(gapShown(120)).toEqual({ unit: "h", text: "2" });
    expect(gapShown(90)).toEqual({ unit: "min", text: "90" });
    expect(gapShown(30)).toEqual({ unit: "min", text: "30" });
    expect(gapShown(0)).toEqual({ unit: "min", text: "0" });
  });
  it("keeps the Worker's 0 to 43200 minute range (30 days) in every unit", () => {
    expect(gapLimits("min")).toEqual([0, 43200]);
    expect(gapLimits("h")).toEqual([0, 720]);
    expect(gapLimits("d")).toEqual([0, 30]);
    expect(wholeIn("31", gapLimits("d"))).toBeNull();
    expect(wholeIn("721", gapLimits("h"))).toBeNull();
  });
});

// Covers how the Loyalty stamps screen reads typed numbers and PINs before saving: leading zeros, Arabic digits,
// ranges and the 4 to 6 digit PIN. Excludes the screen's layout and server rules, which the Worker tests own.
import { describe, expect, it } from "vitest";
import { gapLimits, gapShown, pinOk, wholeIn } from "@/apps/owner/screens/loyalty";
import { categoryWords, itemWords, picked, priceWords, seen } from "@/apps/owner/screens/loyalty-parts/free-item";
import { pressed } from "@/apps/owner/screens/loyalty-parts/rules";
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

  it("fixes, gives, deletes and moves a card from its number, in English and Arabic", () => {
    const screen = readFileSync("apps/owner/screens/loyalty-parts/customers.tsx", "utf8");
    for (const label of ["+ Add a stamp", "+ إضافة ختم", "− Remove one", "− إنقاص ختم", "Delete this card", "حذف هذه البطاقة", "Move to a new number", "نقل إلى رقم جديد"]) {
      expect(screen).toContain(label);
    }
    for (const path of ["/loyalty/guest-card", "/loyalty/fix-count", "/loyalty/remove-guest"]) expect(screen).toContain(path);
  });

  it("lets the owner choose the checkout line: the program's own, their own text in English and Arabic (80 characters each), or none", () => {
    const screen = readFileSync("apps/owner/screens/loyalty-parts/rule-pages.tsx", "utf8");
    for (const label of ["Words under the phone box", "الكلام تحت خانة الرقم", "From my program", "من برنامجي", "My own text", "نص من عندي",
      "No line", "بدون سطر", "Line (English)", "Line (Arabic)", "السطر (بالعربية)"]) {
      expect(screen).toContain(label);
    }
    expect(screen.match(/maxLength=\{80\}/g)).toHaveLength(2);
    // custom text needs both languages before it is saved
    expect(screen).toContain("if (english.trim() && arabic.trim()) save(");
  });
});

describe("one press on a card", () => {
  const card = (stamps: number) => ({ stamps, stampsNeeded: 8, rewardsReady: Math.floor(stamps / 8) });

  it("adds or removes one stamp, and gives or takes back one card's worth", () => {
    expect(pressed(card(5), 8, "add")).toEqual({ next: 6, back: 5 });
    expect(pressed(card(5), 8, "remove")).toEqual({ next: 4, back: 5 });
    expect(pressed(card(5), 8, "give")).toEqual({ next: 13, back: 5 });
    expect(pressed(card(13), 8, "take")).toEqual({ next: 5, back: 13 });
  });

  it("stops at an empty card and at ten free items", () => {
    expect(pressed(card(0), 8, "remove")).toBeNull();
    expect(pressed(card(80), 8, "add")).toBeNull();
    expect(pressed(card(73), 8, "give")).toBeNull();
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

describe("the free item picked from the menu", () => {
  const latte = { id: "p1", productCode: "a", title: { en: "Spanish latte", ar: "سبانش لاتيه" }, options: [], priceMinor: 8500, visible: true, priceVisible: true, categoryIds: ["hot"] };
  const menu = { categories: [{ id: "hot", title: { en: "Hot drinks", ar: "مشروبات ساخنة" } }], products: [latte], currency: "EGP" };

  it("copies the item's name into words the page line and the card read well", () => {
    expect(itemWords(latte.title)).toEqual({ rewardEn: "A free Spanish latte", rewardAr: "سبانش لاتيه هدية" });
    expect(categoryWords(menu.categories[0]!.title).rewardEn).toBe("A free item from Hot drinks");
    expect(itemWords({ ar: "قهوة" })).toEqual({ rewardEn: "A free قهوة", rewardAr: "قهوة هدية" });
    // Within the program's 60 characters.
    const long = "x".repeat(70);
    expect(itemWords({ en: long }).rewardEn).toHaveLength(60);
  });

  it("finds the item or category the saved words came from, and says nothing for words written only for stamps", () => {
    expect(picked("A free Spanish latte", menu)).toEqual({ product: latte });
    expect(picked("A free item from Hot drinks", menu)).toEqual({ category: menu.categories[0] });
    expect(picked("Coffee and a cookie", menu)).toBeNull();
  });

  it("offers only items customers can see, with the price the page shows", () => {
    expect(seen([latte, { ...latte, id: "p2", visible: false }, { ...latte, id: "p3", categoryIds: [] }], menu.categories)).toEqual([latte]);
    expect(priceWords(latte, "EGP")).toBe("85 EGP");
    expect(priceWords({ ...latte, priceVisible: false }, "EGP")).toBe("");
  });
});

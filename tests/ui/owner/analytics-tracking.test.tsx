// Covers owner tracking selection counts and the revision-fenced save boundary.
import { describe, expect, it, vi } from "vitest";
import { groupProducts, saveTrackingRequest, toggleOption, trackingCount, trackingOptionDisabled } from "@/apps/owner/screens/tracking/tracking-model";

describe("owner Analytics tracking", () => {
  it("counts selected actions and products against the combined cap", () => {
    expect(trackingCount({ actions: ["phone", "whatsapp"], productIds: ["p1"] })).toBe(3);
    const selected = trackingCount({ actions: ["phone", "whatsapp"], productIds: ["p1"] });
    expect(selected).toBe(3);
    expect(trackingOptionDisabled(selected, 3, false)).toBe(true);
    expect(trackingOptionDisabled(selected, 3, true)).toBe(false);
  });

  it("sends the selected values with the current revision through PUT", async () => {
    const put = vi.fn(async () => ({ revision: 13 }));
    const selection = { actions: ["phone"] as Array<"phone">, productIds: ["product-1"] };
    await expect(saveTrackingRequest(put, 12, selection)).resolves.toEqual({ revision: 13 });
    expect(put).toHaveBeenCalledWith("/tracking", { expectedRevision: 12, ...selection });
  });
});

describe("owner tracking option model", () => {
  const profileAction = { id: "phone", label: { en: "Phone", ar: "الهاتف" }, selected: false, kind: "action" as const };
  const product = { id: "p1", label: { en: "Tea", ar: "شاي" }, selected: false, kind: "product" as const, category: { en: "Drinks", ar: "مشروبات" } };

  it("saves products in productIds and every other option in actions", () => {
    const start = { actions: [], productIds: [] };
    expect(toggleOption(start, profileAction, true)).toEqual({ actions: ["phone"], productIds: [] });
    expect(toggleOption(start, product, true)).toEqual({ actions: [], productIds: ["p1"] });
    expect(toggleOption({ actions: ["phone"], productIds: ["p1"] }, product, false)).toEqual({ actions: ["phone"], productIds: [] });
  });

  it("groups products under their category and filters by title or category", () => {
    const options = [product, { ...product, id: "p2", label: { en: "Cake", ar: "كيك" }, category: { en: "Sweets", ar: "حلويات" } }];
    expect(groupProducts(options, "en", "").map((group) => group.category)).toEqual(["Drinks", "Sweets"]);
    expect(groupProducts(options, "en", "cake").map((group) => group.options.map((item) => item.id))).toEqual([["p2"]]);
  });
});

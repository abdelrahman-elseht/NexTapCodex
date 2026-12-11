// Covers the owner product tag rules: suggestion toggling in tap order, custom tags with Arabic fallback, the limit, and the stored details shape.
import { describe, expect, it } from "vitest";
import {
  PRODUCT_TAG_LIMIT, PRODUCT_TAG_SUGGESTIONS, addCustomProductTag, customProductTagProblem, productTagsFrom,
  toggleProductTag, withProductTags, type ProductTag,
} from "@/apps/owner/screens/live-editor/editors/product-tags";

const vegan = PRODUCT_TAG_SUGGESTIONS.find((tag) => tag.id === "vegan")!;
const spicy = PRODUCT_TAG_SUGGESTIONS.find((tag) => tag.id === "spicy")!;
const halal = PRODUCT_TAG_SUGGESTIONS.find((tag) => tag.id === "halal")!;

describe("product tag suggestions", () => {
  it("ships each suggestion with English and Arabic text and a unique id", () => {
    expect(PRODUCT_TAG_SUGGESTIONS).toHaveLength(10);
    expect(new Set(PRODUCT_TAG_SUGGESTIONS.map((tag) => tag.id)).size).toBe(10);
    for (const tag of PRODUCT_TAG_SUGGESTIONS) {
      expect(tag.en.trim()).not.toBe("");
      expect(tag.ar.trim()).not.toBe("");
    }
  });
});

describe("toggleProductTag", () => {
  it("adds a tapped suggestion and removes it on a second tap", () => {
    const once = toggleProductTag([], vegan);
    expect(once).toEqual([{ en: "Vegan", ar: "نباتي صرف" }]);
    expect(toggleProductTag(once, vegan)).toEqual([]);
  });

  it("keeps the order the owner tapped, not the suggestion list order", () => {
    let tags: ProductTag[] = [];
    tags = toggleProductTag(tags, halal);
    tags = toggleProductTag(tags, vegan);
    tags = toggleProductTag(tags, spicy);
    expect(tags.map((tag) => tag.en)).toEqual(["Halal", "Vegan", "Spicy"]);
    tags = toggleProductTag(tags, vegan);
    expect(tags.map((tag) => tag.en)).toEqual(["Halal", "Spicy"]);
  });

  it("does not add past the limit and leaves the list unchanged", () => {
    const full = PRODUCT_TAG_SUGGESTIONS.slice(0, PRODUCT_TAG_LIMIT).map(({ en, ar }) => ({ en, ar }));
    const after = toggleProductTag(full, halal);
    expect(after).toHaveLength(PRODUCT_TAG_LIMIT);
    expect(after).toEqual(full);
    expect(after).not.toBe(full);
  });

  it("removes a tag by its English text even when the stored Arabic differs", () => {
    expect(toggleProductTag([{ en: "Spicy", ar: "Hot" }], spicy)).toEqual([]);
  });
});

describe("custom product tags", () => {
  it("stores the typed English and Arabic text", () => {
    expect(addCustomProductTag([], "Sugar-free", "خالٍ من السكر")).toEqual([{ en: "Sugar-free", ar: "خالٍ من السكر" }]);
  });

  it("falls back to the English text when the Arabic field is empty", () => {
    expect(addCustomProductTag([], "  Sugar-free  ", "   ")).toEqual([{ en: "Sugar-free", ar: "Sugar-free" }]);
  });

  it("reports an empty English name, an over-long name, a duplicate and a suggested name", () => {
    expect(customProductTagProblem([], "   ", "")).toBe("empty");
    expect(customProductTagProblem([], "x".repeat(41), "")).toBe("too_long");
    expect(customProductTagProblem([], "Sugar-free", "y".repeat(41))).toBe("too_long");
    expect(customProductTagProblem([{ en: "Sugar-free", ar: "Sugar-free" }], "sugar-free", "")).toBe("duplicate");
    expect(customProductTagProblem([], "vegan", "")).toBe("suggested");
  });

  it("reports the limit when six tags are already selected", () => {
    const full = Array.from({ length: PRODUCT_TAG_LIMIT }, (_, index) => ({ en: `Tag ${index}`, ar: `وسم ${index}` }));
    expect(customProductTagProblem(full, "Seventh", "")).toBe("limit");
    expect(addCustomProductTag(full, "Seventh", "")).toEqual(full);
  });
});

describe("stored tags", () => {
  it("fills the missing language from the other one when reading saved tags", () => {
    expect(productTagsFrom({ tags: [{ en: "Halal" }, { ar: "حار" }, {}] })).toEqual([
      { en: "Halal", ar: "Halal" },
      { en: "حار", ar: "حار" },
    ]);
    expect(productTagsFrom(undefined)).toEqual([]);
  });

  it("writes both languages, keeps facts and includes, and removes the key when no tags remain", () => {
    const details = { facts: [{ label: { en: "Ready in" }, value: { en: "5 min" } }], includes: [{ en: "Lemon" }] };
    const withTags = withProductTags(details, [{ en: "Halal", ar: "حلال" }]);
    expect(withTags).toEqual({ ...details, tags: [{ en: "Halal", ar: "حلال" }] });
    expect(withProductTags(withTags, [])).toEqual(details);
    expect(withProductTags(undefined, [])).toEqual({});
  });

  it("round-trips a selection through the stored shape", () => {
    const tags = addCustomProductTag(toggleProductTag([], spicy), "Sugar-free", "");
    expect(productTagsFrom(withProductTags(undefined, tags))).toEqual(tags);
  });
});

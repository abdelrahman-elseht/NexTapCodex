// Covers the starting category of a product added from the live editor (example sections carry sample category ids).
import { describe, expect, it } from "vitest";
import { blankProduct } from "@/apps/owner/screens/live-editor/editors/catalog-products-editor";

describe("new catalog product", () => {
  const known = [{ id: "cat-real" }];

  it("starts in the category it was added from when that category exists", () => {
    expect(blankProduct("p1", "cat-real", known).categoryIds).toEqual(["cat-real"]);
  });

  it("drops a sample category id that the catalog does not have", () => {
    expect(blankProduct("p1", "coffee", known).categoryIds).toEqual([]);
  });
});

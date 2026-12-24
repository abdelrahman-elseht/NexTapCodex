// Phone-ease batch 1 (Dec 12): daily order work leads the owner menu. The guide's own checks are in help-content.test.ts.
import { describe, expect, it } from "vitest";
import { navGroups } from "@/apps/owner/workspace";

describe("owner menu order", () => {
  it("puts Order history, Loyalty stamps and Pager devices first on a page that takes orders", () => {
    for (const locale of ["en", "ar"] as const) {
      const groups = navGroups("b", "p", locale, true);
      expect(groups[0]?.items.map((item) => item.id)).toEqual(["order-history", "loyalty", "pager-devices"]);
      const ids = groups.flatMap((group) => group.items.map((item) => item.id));
      expect(new Set(ids).size).toBe(ids.length);
      expect(ids).toContain("help");
    }
  });
  it("has no Orders group on a page without the pager", () => {
    const ids = navGroups("b", "p", "en", false).flatMap((group) => group.items.map((item) => item.id));
    expect(ids).not.toContain("order-history");
    expect(ids[0]).toBe("overview");
  });
});

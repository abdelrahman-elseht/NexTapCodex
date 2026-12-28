import { describe, expect, it } from "vitest";
import { staffNavigationFor } from "@/apps/staff/features/staff-navigation";

const hrefs = (groups: ReturnType<typeof staffNavigationFor>) => groups.flatMap((group) => group.items.map((item) => item.href));

describe("staff sidebar", () => {
  it("shows no business links before a business is picked", () => {
    const groups = staffNavigationFor("en", undefined);
    expect(hrefs(groups)).toEqual(["/", "/palettes", "/page-refresh", "/staff-access"]);
    // No link may lead to "/business/" (the "This staff page is not available" screen).
    expect(hrefs(groups).some((href) => href.startsWith("/business"))).toBe(false);
    // The Operations group has only business links, so it is left out instead of showing as an empty heading.
    expect(groups.map((group) => group.id)).toEqual(["workspace", "admin"]);
  });

  it("points Overview and the other business links at the picked business", () => {
    const groups = staffNavigationFor("en", "biz-1");
    const overview = groups[0]!.items.find((item) => item.id === "overview");
    expect(overview?.href).toBe("/business/biz-1");
    expect(hrefs(groups)).toContain("/business/biz-1/schedules");
    expect(groups.map((group) => group.id)).toEqual(["workspace", "operations", "admin"]);
  });

  it("uses Arabic names in Arabic", () => {
    const groups = staffNavigationFor("ar", "biz-1");
    expect(groups[0]!.label).toBe("مساحة العمل");
    expect(groups[0]!.items.find((item) => item.id === "overview")?.label).toBe("نظرة عامة");
  });
});

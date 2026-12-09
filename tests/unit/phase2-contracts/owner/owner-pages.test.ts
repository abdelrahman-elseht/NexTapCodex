import { describe, expect, it } from "vitest";
import { validateOwnerSectionOrder } from "../../../../workers/phase1-foundation/src/domain/owner-pages";

describe("owner section ordering", () => {
  it("accepts a permutation containing every existing section exactly once", () => {
    expect(() => validateOwnerSectionOrder(["about", "gallery", "faq"], ["faq", "about", "gallery"]))
      .not.toThrow();
  });

  it.each([
    [[], []],
    [["about", "gallery"], ["about"]],
    [["about", "gallery"], ["about", "about"]],
    [["about", "gallery"], ["about", "unknown"]],
  ])("rejects incomplete, duplicate, or invalid order %j", (current, requested) => {
    expect(() => validateOwnerSectionOrder(current, requested)).toThrowError("invalid_section_order");
  });
});

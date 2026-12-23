import { describe, expect, it } from "vitest";
import { validateProfileSectionLists } from "../../workers/phase1-foundation/src/profile-ui/profile-sections";

describe("profile section draft validation", () => {
  it("accepts unique movable section IDs and rejects fixed, unknown, duplicate, or oversized lists", () => {
    expect(() => validateProfileSectionLists({ sectionOrder: ["services", "about"], hiddenSections: ["reviews"] })).not.toThrow();
    for (const value of [
      { sectionOrder: ["brand-bar"] },
      { hiddenSections: ["not-a-section"] },
      { sectionOrder: ["services", "services"] },
      { hiddenSections: Array(21).fill("services") },
    ]) expect(() => validateProfileSectionLists(value)).toThrow();
  });
});

import { describe, expect, it } from "vitest";
import { hasCapability } from "../../../../workers/phase1-foundation/src/security/capabilities";

describe("staff capability boundaries", () => {
  it("keeps lead access explicit and slug changes outside general edit", () => {
    expect(hasCapability("administrator", "leads:read")).toBe(true);
    expect(hasCapability("auditor", "leads:read")).toBe(true);
    expect(hasCapability("editor", "leads:read")).toBe(false);
    expect(hasCapability("administrator", "slug:manage")).toBe(false);
    expect(hasCapability("editor", "slug:manage")).toBe(false);
  });
});

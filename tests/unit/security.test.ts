import { describe, expect, it } from "vitest";
import { hasCapability, roleCapabilities } from "../../workers/phase1-foundation/src/security/capabilities";
import { redact, safeRequestPath } from "../../workers/phase1-foundation/src/security/redaction";

describe("staff capability contract", () => {
  it("matches the approved global role matrix", () => {
    expect(roleCapabilities.administrator).toEqual(["read", "edit", "media", "publish", "inventory", "export", "delete", "entitlement:manage", "leads:read", "leads:export", "palettes:manage"]);
    expect(roleCapabilities.publisher).toEqual(["read", "edit", "media", "publish"]);
    expect(roleCapabilities.editor).toEqual(["read", "edit", "media"]);
    expect(roleCapabilities.inventory).toEqual(["read", "inventory", "export"]);
    expect(roleCapabilities.auditor).toEqual(["read", "leads:read"]);
  });

  it("does not grant unknown capabilities", () => {
    expect(hasCapability("auditor", "delete")).toBe(false);
  });
});

describe("diagnostic redaction", () => {
  it("redacts sensitive metadata recursively", () => {
    expect(redact({ operation: "edit", phone: "+201000000000", nested: { draft: "private" } })).toEqual({
      operation: "edit",
      phone: "[REDACTED]",
      nested: { draft: "[REDACTED]" },
    });
  });

  it("removes card tokens from logged paths", () => {
    expect(safeRequestPath("/c/full-secret-token/contact.vcf")).toBe("/c/[REDACTED]/contact.vcf");
  });
});

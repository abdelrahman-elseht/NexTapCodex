import { describe, expect, it } from "vitest";
import { validateDisplayName } from "../../workers/phase1-foundation/src/domain/owner-display-name";
// Covers the owner's display name rules (domain/owner-display-name.ts): trimmed, 1 to 60 characters, letters, spaces and basic punctuation in any script.

describe("owner display name", () => {
  it.each([["  Sara  ", "Sara"], ["سارة أحمد", "سارة أحمد"], ["Anne-Marie O'Neil", "Anne-Marie O'Neil"], ["José   María", "José María"], ["李 小龍", "李 小龍"], ["مُحَمَّد", "مُحَمَّد"], ["Dr. Ali", "Dr. Ali"]])("accepts %j", (raw, expected) => {
    expect(validateDisplayName(raw)).toBe(expected);
  });

  it.each([[""], ["   "], ["x".repeat(61)], ["<b>Sara</b>"], ["Sara1"], ["Sara\nAhmed\u0000"], ["'; DROP TABLE x;--"], ["-Sara"], ["😀"], ["a@b.com"]])("refuses %j", (raw) => {
    expect(() => validateDisplayName(raw)).toThrowError(expect.objectContaining({ code: "invalid_display_name", status: 400 }));
  });

  it("allows exactly 60 characters", () => {
    expect(validateDisplayName("x".repeat(60))).toHaveLength(60);
  });
});

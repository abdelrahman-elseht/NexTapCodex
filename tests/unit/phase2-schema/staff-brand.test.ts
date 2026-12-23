import { describe, expect, it } from "vitest";
import {
  assertSupportedIanaTimezone,
  isSupportedIanaTimezone,
} from "../../../workers/phase1-foundation/src/domain/staff-brand";

describe("staff brand and timezone domain validation", () => {
  it("accepts supported IANA zones and rejects malformed or unsupported names", () => {
    expect(isSupportedIanaTimezone("Africa/Cairo")).toBe(true);
    expect(isSupportedIanaTimezone("America/Toronto")).toBe(true);
    expect(isSupportedIanaTimezone("Mars/Olympus")).toBe(false);
    expect(isSupportedIanaTimezone(" Africa/Cairo")).toBe(false);
    expect(() => assertSupportedIanaTimezone("Mars/Olympus")).toThrowError(
      expect.objectContaining({ code: "invalid_timezone", status: 400 }),
    );
  });
});

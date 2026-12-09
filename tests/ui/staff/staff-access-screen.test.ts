import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const screenSource = readFileSync(new URL("../../../apps/staff/features/screens/staff-access.tsx", import.meta.url), "utf8");
const staffAccessSource = screenSource;

describe("staff access screen source", () => {
  it("localizes the role selector and capability names for Arabic", () => {
    expect(screenSource).toContain('ar ? "دور" : "Role for"');
    expect(screenSource).toContain('administrator: ar ? "مسؤول" : "Administrator"');
    expect(screenSource).toContain('"leads:read": "قراءة العملاء المحتملين"');
    expect(screenSource).toContain('"entitlement:manage": "إدارة الاستحقاقات"');
    expect(screenSource).toContain("capabilityLabels[capability] ?? capability");
  });

  it("controls the role selector from the latest server record", () => {
    expect(staffAccessSource).toContain("value={record.role}");
    expect(staffAccessSource).not.toContain("defaultValue={record.role}");
    expect(staffAccessSource).toMatch(/catch\s*\(error\)\s*\{\s*setMessage\(accessErrorCopy\(failed\(error\)\.code, ar\)\);\s*access\.reload\(\);/);
  });

  it("shows a localized stale-change message and lets staff refresh the selector", () => {
    expect(staffAccessSource).toMatch(/revision_conflict:\s*\[\s*"[^"]+",\s*"[^"]+"\s*\]/);
    expect(staffAccessSource).toMatch(/function accessErrorCopy\(code: string, arabic: boolean\)[\s\S]*?return messages\[code\]\?\.\[arabic \? 1 : 0\]/);
    expect(staffAccessSource).toContain('ar ? "تحديث القائمة" : "Refresh list"');
    expect(staffAccessSource).toContain("value={record.role}");
    expect(staffAccessSource).toContain("onClick={access.reload}");
    expect(staffAccessSource).toContain("accessErrorCopy(failed(error).code, ar)");
    expect(staffAccessSource).not.toContain("setMessage(failed(error).message)");
  });
});

import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ApiRequestError } from "@/apps/shared";
import type { StaffAccessRecord } from "@/apps/staff/features/staff-api";
import { StaffList } from "@/apps/staff/features/screens/staff-access";
import { accessErrorCopy, capabilityList, changeConsequences, orderedStaff, roleCapabilities, rowLimits } from "@/apps/staff/features/screens/staff-access-model";
import { failed } from "@/apps/staff/features/staff-state";
import { roleCapabilities as workerRoleCapabilities } from "@/workers/phase1-foundation/src/security/capabilities";

const record = (subject: string, role: StaffAccessRecord["role"], active = 1): StaffAccessRecord =>
  ({ subject, role, active, updatedAt: "2026-12-13T00:00:00.000Z", capabilities: [...roleCapabilities[role]] });

describe("staff access rules shown on the screen", () => {
  it("matches the Worker's role capabilities", () => {
    expect(roleCapabilities).toEqual(workerRoleCapabilities);
  });

  it("locks the viewer's own row and the only active administrator", () => {
    const staff = [record("ana", "administrator"), record("bo", "editor"), record("cy", "administrator", 0)];
    expect(rowLimits(staff[0]!, staff, "bo")).toMatchObject({ self: false, lastAdministrator: true, canChangeRole: false, canToggleActive: false });
    expect(rowLimits(staff[1]!, staff, "bo")).toMatchObject({ self: true, canChangeRole: false, canToggleActive: false });
    expect(rowLimits(staff[2]!, staff, "bo")).toMatchObject({ self: false, lastAdministrator: false, canChangeRole: true, canToggleActive: true });
    const twoAdmins = [record("ana", "administrator"), record("dee", "administrator")];
    expect(rowLimits(twoAdmins[1]!, twoAdmins, "ana")).toMatchObject({ lastAdministrator: false, canChangeRole: true });
  });

  it("says what a role change adds and removes before it is saved", () => {
    const lines = changeConsequences(record("bo", "editor"), { role: "inventory", active: true }, "en");
    expect(lines).toEqual([
      "Role: Editor → Inventory.",
      "Adds: make and assign cards · download card files and see recovery.",
      "Removes: change business and page details · add and delete photos.",
      "The reason is saved in the audit log.",
    ]);
    const arabic = changeConsequences(record("bo", "editor"), { role: "editor", active: false }, "ar");
    expect(arabic[0]).toContain("لن يتمكن bo");
  });

  it("lists active people first and filters by name or role", () => {
    const staff = [record("zed", "editor", 0), record("amy", "auditor"), record("ben", "editor")];
    expect(orderedStaff(staff, "").map((entry) => entry.subject)).toEqual(["amy", "ben", "zed"]);
    expect(orderedStaff(staff, "edit").map((entry) => entry.subject)).toEqual(["ben", "zed"]);
  });

  it("uses plain words for capabilities and errors in both languages", () => {
    expect(capabilityList(["entitlement:manage", "leads:read"], "en")).toBe("change plans and archive businesses · see Wi-Fi sign-ups");
    expect(accessErrorCopy("last_administrator", "ar")).toBe("يجب الإبقاء على مسؤول نشط واحد على الأقل.");
    expect(accessErrorCopy("something_new", "en")).toBe("Staff access could not be updated. Refresh the list and try again.");
  });
});

describe("staff access list", () => {
  const staff = [record("test-admin", "administrator"), record("test-auditor", "auditor", 0)];

  it("marks the signed-in administrator and explains why their controls are off", () => {
    const html = renderToStaticMarkup(<StaffList staff={staff} viewer="test-admin" search="" onSearch={vi.fn()} locale="en" pending={false} onChange={vi.fn()} />);
    expect(html).toContain(">You<");
    expect(html).toContain("This is you. Only another administrator can change your role or deactivate you.");
    expect(html).toContain("1 active of 2");
    expect(html).toContain('aria-label="Role for test-auditor"');
    expect(html).toContain("Can: see businesses and pages · see Wi-Fi sign-ups");
    expect(html.indexOf("test-admin")).toBeLessThan(html.indexOf("test-auditor"));
  });

  it("shows a no-match state with a way to clear the search", () => {
    const html = renderToStaticMarkup(<StaffList staff={staff} viewer="test-admin" search="nobody" onSearch={vi.fn()} locale="ar" pending={false} onChange={vi.fn()} />);
    expect(html).toContain("لا نتائج");
    expect(html).toContain("مسح البحث");
  });
});

describe("staff request errors", () => {
  it("turns statuses and bare codes into plain wording in the staff language", () => {
    expect(failed(new ApiRequestError({ code: "forbidden", message: "forbidden" }, 403), "ar").message).toContain("اطلب من مسؤول NexTap");
    expect(failed(new ApiRequestError({ code: "rate_limited", message: "rate_limited" }, 429), "en").message).toBe("Too many requests in a short time. Wait a moment and try again.");
    expect(failed(new ApiRequestError({ code: "slug_taken", message: "That address is taken.", requestId: "req-1" }, 409), "en")).toEqual({ code: "slug_taken", message: "That address is taken.", requestId: "req-1" });
    expect(failed(new TypeError("fetch failed"), "en").code).toBe("network_error");
  });
});

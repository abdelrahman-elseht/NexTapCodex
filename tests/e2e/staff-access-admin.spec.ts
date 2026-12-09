import { expect, test } from "@playwright/test";
import { proxyLocalWorker } from "./local-worker";

const workerOrigin = "http://127.0.0.1:8787";
const staffAccessUrl = `${workerOrigin}/admin/staff-access`;
const adminHeaders = { "x-local-test-staff": "test-admin", "content-type": "application/json" };

type StaffAccessRecord = {
  subject: string;
  role: "administrator" | "publisher" | "editor" | "inventory" | "auditor";
  active: number;
  updatedAt: string;
  capabilities: string[];
};

test("administrator manages staff access with audited, revision-safe role changes", {
  tag: "@story:AUTH-04 @domain:authorization @risk:high @env:local @mutation:write",
}, async ({ page }) => {
  let originalAuditor: StaffAccessRecord | undefined;
  try {
    await proxyLocalWorker(page, { "x-local-test-staff": "test-admin" });
    await page.goto("http://127.0.0.1:4193/staff-access");

    await expect(page.getByRole("heading", { name: "Staff access" })).toBeVisible();
    const staffAccess = page.getByRole("main").filter({
      has: page.getByRole("heading", { name: "Staff access" }),
    });
    const auditorCard = page.locator('[data-slot="card"]').filter({
      has: page.getByRole("heading", { name: "test-auditor" }),
    });
    const directory = await page.request.get(staffAccessUrl, { headers: { "x-local-test-staff": "test-admin" } });
    expect(directory.status()).toBe(200);
    const { staff } = await directory.json() as { staff: StaffAccessRecord[] };
    const auditor = staff.find((record) => record.subject === "test-auditor");
    expect(auditor).toBeDefined();
    if (!auditor) throw new Error("The synthetic test-auditor identity is missing.");
    originalAuditor = auditor;
    await expect(page.getByText("test-auditor", { exact: true })).toBeVisible();
    await expect(page.getByLabel("Role for test-auditor")).toHaveValue(auditor.role);
    await expect(auditorCard).toContainText(`${auditor.active ? "Active" : "Inactive"} \u00b7 ${auditor.capabilities.join(", ")}`);

    const update = (record: StaffAccessRecord, role: StaffAccessRecord["role"], active: boolean, reason: string) => ({
      role, active, expectedRole: record.role, expectedActive: Boolean(record.active),
      expectedUpdatedAt: record.updatedAt, reason,
    });
    const currentRecord = async () => {
      const response = await page.request.get(staffAccessUrl, { headers: { "x-local-test-staff": "test-admin" } });
      expect(response.status()).toBe(200);
      const result = await response.json() as { staff: StaffAccessRecord[] };
      const record = result.staff.find((entry) => entry.subject === "test-auditor");
      if (!record) throw new Error("The synthetic test-auditor identity disappeared.");
      return record;
    };

    // Invalid audit reasons must be rejected before any access state changes.
    for (const reason of ["", "   \t  "]) {
      const rejected = await page.request.put(`${staffAccessUrl}/test-auditor`, {
        headers: adminHeaders,
        data: update(auditor, "inventory", Boolean(auditor.active), reason),
      });
      expect(rejected.status()).toBe(400);
      expect(await currentRecord()).toMatchObject(auditor);
    }

    // Advance the record after the screen loaded so its next write exercises the stale revision guard.
    const concurrentWrite = await page.request.put(`${staffAccessUrl}/test-auditor`, {
      headers: adminHeaders,
      data: update(auditor, "inventory", Boolean(auditor.active), "E2E concurrent access update"),
    });
    expect(concurrentWrite.status()).toBe(200);
    const inventoryRecord = await currentRecord();

    await page.getByLabel("Reason for change").fill("E2E role change after stale revision");
    await page.getByLabel("Role for test-auditor").selectOption("editor");
    await expect(staffAccess.getByRole("status").filter({
      hasText: "Staff access changed since it was loaded. The list was refreshed; review the current role and try again.",
    })).toHaveText("Staff access changed since it was loaded. The list was refreshed; review the current role and try again.");

    // The rejected stale write leaves the concurrent role, active status, and capabilities intact.
    await expect(page.getByLabel("Role for test-auditor")).toHaveValue("inventory");
    await expect(auditorCard.getByText(/^(Active|Inactive).*read, inventory, export/)).toBeVisible();
    expect(await currentRecord()).toMatchObject(inventoryRecord);

    // A fresh write demonstrates role-derived capabilities.
    await page.getByLabel("Reason for change").fill("E2E capability verification");
    await page.getByLabel("Role for test-auditor").selectOption("editor");
    await expect(staffAccess.getByRole("status").filter({ hasText: "Staff access updated." })).toHaveText("Staff access updated.");
    await expect(auditorCard.getByText(/^(Active|Inactive).*read, edit, media/)).toBeVisible();

    if (!auditor.active) {
      await page.getByLabel("Reason for change").fill("E2E activate before status change verification");
      await auditorCard.getByRole("button", { name: "Activate" }).click();
      await expect(staffAccess.getByRole("status").filter({ hasText: "Staff access updated." })).toHaveText("Staff access updated.");
      await expect(auditorCard.getByText(/^Active/)).toBeVisible();
    }
    await page.getByLabel("Reason for change").fill("E2E status change verification");
    await auditorCard.getByRole("button", { name: "Deactivate" }).click();
    await expect(staffAccess.getByRole("status").filter({ hasText: "Staff access updated." })).toHaveText("Staff access updated.");
    await expect(auditorCard.getByText(/^Inactive · read, edit, media/)).toBeVisible();
    await page.getByLabel("Reason for change").fill("E2E restore synthetic staff access");
    await auditorCard.getByRole("button", { name: "Activate" }).click();
    await expect(staffAccess.getByRole("status").filter({ hasText: "Staff access updated." })).toHaveText("Staff access updated.");
    await expect(auditorCard.getByText(/^(Active|Inactive).*read, edit, media/)).toBeVisible();

    // A non-administrator cannot mutate the directory, and the denied attempt is state-neutral.
    const editorRecord = await currentRecord();
    const deniedMutation = await page.request.put(`${staffAccessUrl}/test-auditor`, {
      headers: { ...adminHeaders, "x-local-test-staff": "test-auditor" },
      data: update(editorRecord, "auditor", true, "E2E denied non-admin update"),
    });
    expect(deniedMutation.status()).toBe(403);
    expect(await currentRecord()).toMatchObject(editorRecord);

    const nonAdmin = await page.request.get(staffAccessUrl, { headers: { "x-local-test-staff": "test-auditor" } });
    expect(nonAdmin.status()).toBe(403);
  } finally {
    try {
      if (originalAuditor) {
        const response = await page.request.get(staffAccessUrl, { headers: { "x-local-test-staff": "test-admin" } });
        expect(response.status()).toBe(200);
        const result = await response.json() as { staff: StaffAccessRecord[] };
        const current = result.staff.find((record) => record.subject === originalAuditor!.subject);
        if (current && (current.role !== originalAuditor.role || Boolean(current.active) !== Boolean(originalAuditor.active))) {
          const restored = await page.request.put(`${staffAccessUrl}/${encodeURIComponent(current.subject)}`, {
            headers: adminHeaders,
            data: {
              role: originalAuditor.role, active: Boolean(originalAuditor.active),
              expectedRole: current.role, expectedActive: Boolean(current.active),
              expectedUpdatedAt: current.updatedAt, reason: "E2E cleanup restore original staff access",
            },
          });
          expect(restored.status()).toBe(200);
        }
      }
    } finally {
      await page.unrouteAll({ behavior: "wait" });
    }
  }
});

test("non-administrator cannot open staff access administration", {
  tag: "@story:AUTH-04 @domain:authorization @risk:high @env:local @mutation:read",
}, async ({ page }) => {
  try {
    await proxyLocalWorker(page, { "x-local-test-staff": "test-auditor" });
    await page.goto("http://127.0.0.1:4193/staff-access");

    await expect(page.getByRole("heading", { name: "Staff access" })).toBeVisible();
    await expect(page.getByText("Your staff account does not have access to this business or operation. Ask a NexTap administrator to review your grant.")).toBeVisible();
    await expect(page.getByLabel("Role for test-auditor")).toHaveCount(0);
  } finally {
    await page.unrouteAll({ behavior: "wait" });
  }
});

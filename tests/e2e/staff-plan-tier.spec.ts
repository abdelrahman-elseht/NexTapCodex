import { expect, test } from "@playwright/test";
import { proxyLocalWorker } from "./local-worker";

const workerOrigin = "http://127.0.0.1:8787";
const businessId = "biz-test-001";
const staffHeaders = { "x-local-test-staff": "test-admin", "content-type": "application/json" };

test("staff assigns a plan tier with an audited reason and the owner sees the new limits", {
  tag: "@domain:entitlements @risk:high @env:local @mutation:write",
}, async ({ page, request }, testInfo) => {
  const before = await (await request.get(`${workerOrigin}/admin/businesses/${businessId}/plan-tier`, { headers: staffHeaders })).json() as { tier: number };
  const target = before.tier === 3 ? 4 : 3;

  await proxyLocalWorker(page, { "x-local-test-staff": "test-admin" });
  await page.goto(`http://127.0.0.1:4193/business/${businessId}/settings`);
  const tierGroup = page.getByRole("group", { name: "Choose tier" });
  await expect(tierGroup).toBeVisible();
  const update = page.getByRole("button", { name: "Update plan" });
  await tierGroup.getByRole("radio").nth(target - 1).check();
  await expect(update).toBeDisabled();
  await page.getByLabel("Reason (required for the audit log)").fill("E2E plan change");
  const saved = page.waitForResponse((response) => response.url().endsWith("/plan-tier") && response.request().method() === "PUT");
  await update.click();
  await page.getByRole("dialog").getByRole("button", { name: "Change the plan" }).click();
  expect((await saved).status()).toBe(200);
  await expect(page.getByText(`Tier ${target}`, { exact: true }).first()).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath(`${testInfo.project.name}-staff-plan-tier.png`), fullPage: true });

  await page.unrouteAll({ behavior: "wait" });
  await proxyLocalWorker(page, { "x-local-test-owner": "phase2-owner", "x-local-test-owner-email": "owner@example.test" });
  await page.goto(`http://127.0.0.1:4194/owner/businesses/${businessId}/pages/page-test-001/usage`);
  const main = page.getByTestId("owner-main");
  await expect(main).toHaveAttribute("data-page", "owner-usage");
  await expect(main.getByText(`Tier ${target}`)).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath(`${testInfo.project.name}-owner-plan-usage.png`), fullPage: true });
  await page.unrouteAll({ behavior: "wait" });

  // Restore the shared synthetic business so later specs keep their seeded entitlements.
  const current = await (await request.get(`${workerOrigin}/admin/businesses/${businessId}/plan-tier`, { headers: staffHeaders })).json() as { revision: number };
  const restored = await request.put(`${workerOrigin}/admin/businesses/${businessId}/plan-tier`, {
    headers: staffHeaders, data: { tier: before.tier, reason: "E2E restore", expectedRevision: current.revision },
  });
  expect(restored.status()).toBe(200);
});

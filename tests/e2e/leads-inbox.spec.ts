import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { proxyLocalWorker } from "./local-worker";

const worker = "http://127.0.0.1:8787";
const staff = { "x-local-test-staff": "test-admin" };
const owner = { "x-local-test-owner": "phase2-owner", "x-local-test-owner-email": "owner@example.test" };
// Direct owner API calls must carry the same revision fences the owner app sends.
const ownerApi = { ...owner, "x-owner-grant-revision": "1", "x-owner-service-revision": "1", "x-owner-assignment-revision": "1",
  "x-owner-module-revision": "1", "x-owner-page-grant-revision": "0" };

test("Wi-Fi leads flow through owner and staff inboxes with safe CSV and access checks", { tag: "@story:PUB-01 @domain:leads @risk:high @env:local @mutation:write" }, async ({ page, request }, info) => {
  test.slow();
  const marker = `E2E-${info.project.name}-${Date.now()}`;
  await page.goto(`${worker}/local/live/b/synthetic-profile`);
  await page.locator('[data-wifi-form] input[name="name"]').fill(`=SUM(1,1) ${marker}`);
  await page.locator('[data-wifi-form] button[type="submit"]').click();
  await expect(page.locator("[data-wifi-form]")).toBeHidden();

  await proxyLocalWorker(page, owner);
  await page.goto("http://127.0.0.1:4194/owner/businesses/biz-test-001/pages/page-test-001/leads");
  const main = page.getByTestId("owner-main");
  await expect(main).toHaveAttribute("data-page", "owner-leads");
  await expect(main).toContainText(marker, { timeout: 20_000 });
  await page.getByLabel("Search leads").fill(marker);
  await page.getByRole("button", { name: "Apply filters" }).click();
  await expect(main).toContainText(marker, { timeout: 20_000 });
  const downloadWait = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export CSV" }).click();
  const download = await downloadWait;
  expect(download.suggestedFilename()).toBe("wifi-leads.csv");
  const csvPath = info.outputPath("leads.csv");
  await download.saveAs(csvPath);
  expect(await readFile(csvPath, "utf8")).toContain(`"'=SUM(1,1) ${marker}"`);
  const leadSearch = await request.get(`${worker}/owner/businesses/biz-test-001/pages/page-test-001/leads?limit=100&search=${encodeURIComponent(marker)}`, { headers: ownerApi });
  expect(leadSearch.status()).toBe(200);
  const data = await leadSearch.json() as { leads: Array<{ id: string }> };
  const leadId = data.leads[0]?.id;
  expect(leadId).toBeTruthy();
  const staffInbox = await request.get(`${worker}/admin/businesses/biz-test-001/pages/page-test-001/leads?limit=100&search=${encodeURIComponent(marker)}`, { headers: staff });
  expect(staffInbox.status()).toBe(200);
  expect(JSON.stringify(await staffInbox.json())).toContain(marker);
  // The lead row is the innermost grid that holds both the marker and its Delete action.
  const listItem = main.locator("div.grid").filter({ hasText: marker }).filter({ has: page.getByRole("button", { name: "Delete" }) }).last();
  await listItem.getByRole("button", { name: "Delete" }).click();
  const confirmation = main.getByRole("alert");
  await expect(confirmation).toContainText("Delete this lead permanently?");
  await confirmation.getByRole("button", { name: "Confirm delete" }).click();
  await expect(main).not.toContainText(marker, { timeout: 20_000 });

  await page.unrouteAll({ behavior: "wait" });
  await proxyLocalWorker(page, staff);
  await page.goto("http://127.0.0.1:4193/business/biz-test-001/leads");
  await expect(page.getByText("Leads", { exact: true }).first()).toBeVisible({ timeout: 20_000 });
  const staffLeads = await request.get(`${worker}/admin/businesses/biz-test-001/pages/page-test-001/leads?limit=100&search=${encodeURIComponent(marker)}`, { headers: staff });
  expect(staffLeads.status()).toBe(200);
  expect((await staffLeads.json() as { leads: unknown[] }).leads).toHaveLength(0);

  await page.unrouteAll({ behavior: "wait" });
  await proxyLocalWorker(page, { ...owner, "x-local-test-owner-email": "wrong@example.test" });
  await page.goto("http://127.0.0.1:4194/owner/businesses/biz-test-001/pages/page-test-001/leads");
  await expect(page.getByTestId("owner-main").getByRole("alert")).toBeVisible({ timeout: 20_000 });
});

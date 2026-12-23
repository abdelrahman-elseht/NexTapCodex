import { expect, test } from "@playwright/test";
import { proxyLocalWorker } from "./local-worker";

const worker = "http://127.0.0.1:8787";
const businessId = "biz-test-001";
const staff = { "x-local-test-staff": "test-admin", "content-type": "application/json" };

test("staff archives and restores a branch page", {
  tag: "@domain:staff-lifecycle @risk:high @env:local @mutation:write",
}, async ({ page, request }, testInfo) => {
  const suffix = testInfo.project.name.replace(/[^a-z0-9-]/gi, "-").toLowerCase();
  const slug = `archive-check-${suffix}-${crypto.randomUUID().slice(0, 8)}`;
  const created = await request.post(`${worker}/admin/businesses/${businessId}/branches`, {
    headers: staff,
    data: {
      parentPageId: "page-test-001", title: `Archive check ${suffix}`, slug,
      language: "en", templateId: "profile-default", initialProfile: {},
    },
  });
  expect(created.status()).toBe(201);
  const { pageId } = await created.json() as { pageId: string };

  await proxyLocalWorker(page, { "x-local-test-staff": "test-admin" });
  await page.goto(`http://127.0.0.1:4193/business/${businessId}/branches`);
  await expect(page.getByRole("heading", { name: "Branches & pages" })).toBeVisible();
  const row = page.locator("li").filter({ hasText: `Archive check ${suffix}` });
  await expect(row).toBeVisible();
  await row.getByRole("button", { name: "Archive" }).click();
  await page.getByLabel("Reason for this action").fill("E2E archive and restore");
  await page.getByRole("button", { name: "Confirm" }).click();
  await expect(row).toHaveCount(0);

  await page.getByLabel("Show archived").check();
  const archivedRow = page.locator("li").filter({ hasText: `Archive check ${suffix}` });
  await expect(archivedRow).toBeVisible();
  await expect(archivedRow.getByText("archived", { exact: false })).toBeVisible();
  await expect((await request.get(`${worker}/local/preview/${encodeURIComponent(pageId)}`, { headers: staff })).status()).toBe(404);

  await archivedRow.getByRole("button", { name: "Restore" }).click();
  await page.getByLabel("Reason for this action").fill("E2E restore archived branch");
  await page.getByRole("button", { name: "Confirm" }).click();
  await expect(page.locator("li").filter({ hasText: `Archive check ${suffix}` })).toBeVisible();
  await expect((await request.get(`${worker}/local/preview/${encodeURIComponent(pageId)}`, { headers: staff })).status()).not.toBe(404);
  await page.unrouteAll({ behavior: "wait" });
});

test("staff API rejects archiving the business main page", {
  tag: "@domain:staff-lifecycle @risk:high @env:local @mutation:write",
}, async ({ request }) => {
  const mainPage = await request.get(`${worker}/admin/businesses/${businessId}/pages/page-test-001`, { headers: staff });
  expect(mainPage.status()).toBe(200);
  const { revision } = await mainPage.json() as { revision: number };
  const response = await request.post(`${worker}/admin/businesses/${businessId}/pages/page-test-001/archive`, {
    headers: staff, data: { expectedRevision: revision, reason: "E2E main page guard" },
  });
  expect(response.status()).toBe(409);
});

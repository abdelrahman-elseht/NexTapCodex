import { expect, test } from "@playwright/test";
import { proxyLocalWorker } from "./local-worker";

const workerOrigin = "http://127.0.0.1:8787";
const businessId = "biz-test-001";
const pageId = "page-test-001";
const staffHeaders = { "x-local-test-staff": "test-admin", "content-type": "application/json" };

test("staff manages palettes and assigns a page business type", {
  tag: "@domain:presentation @risk:medium @env:local @mutation:write",
}, async ({ page, request }, testInfo) => {
  await proxyLocalWorker(page, { "x-local-test-staff": "test-admin" });
  await page.goto("http://127.0.0.1:4193/palettes");
  const name = `E2E ${testInfo.project.name}`;
  await page.getByLabel("English name").fill(name);
  await page.getByLabel("Arabic name").fill(`اختبار ${testInfo.project.name}`);
  const create = page.waitForResponse((response) => response.url().endsWith("/admin/profile-palettes") && response.request().method() === "POST");
  await page.getByRole("button", { name: "Create palette" }).click();
  expect((await create).status()).toBe(201);
  await expect(page.getByRole("listitem", { name })).toBeVisible();

  const beforeResponse = await request.get(`${workerOrigin}/admin/businesses/${businessId}/pages/${pageId}`, { headers: staffHeaders });
  expect(beforeResponse.status()).toBe(200);
  const before = await beforeResponse.json() as { businessTypePresetId?: string; draftRevision: number };
  try {
    await page.goto(`http://127.0.0.1:4193/business/${businessId}/profile?pageId=${pageId}`);
    await page.getByRole("combobox", { name: "Type" }).click();
    await page.getByRole("option", { name: "Restaurant / café" }).click();
    const save = page.waitForResponse((response) => response.url().endsWith("/business-type-preset") && response.request().method() === "PUT");
    await page.getByRole("button", { name: "Save business type" }).click();
    expect((await save).status()).toBe(200);
    await expect(page.getByRole("status").filter({ hasText: "Saved. Republish the page to apply it publicly." })).toBeVisible();
  } finally {
    const currentResponse = await request.get(`${workerOrigin}/admin/businesses/${businessId}/pages/${pageId}`, { headers: staffHeaders });
    expect(currentResponse.status()).toBe(200);
    const current = await currentResponse.json() as { draftRevision: number };
    const restored = await request.put(`${workerOrigin}/admin/businesses/${businessId}/pages/${pageId}/business-type-preset`, {
      headers: staffHeaders,
      data: { presetId: before.businessTypePresetId ?? "general", expectedRevision: current.draftRevision },
    });
    expect(restored.status()).toBe(200);
  }
});

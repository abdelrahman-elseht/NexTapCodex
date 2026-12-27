import { Buffer } from "node:buffer";
import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { opaqueAvif } from "../fixtures/phase1-d1/avif-fixtures";
import { proxyLocalWorker } from "./local-worker";

const workerOrigin = "http://127.0.0.1:8787";
const businessId = "biz-test-001";
const pageId = "page-test-001";
const staffHeaders = { "x-local-test-staff": "test-admin", "content-type": "application/json" };

async function openStaffRoute(page: Page, route: string) {
  await proxyLocalWorker(page, { "x-local-test-staff": "test-admin" });
  await page.goto(`http://127.0.0.1:4193/business/${businessId}/${route}`);
}

async function captureLocaleEvidence(page: Page, testInfo: TestInfo, name: string) {
  async function capture(locale: "ltr" | "rtl") {
    const hasHorizontalOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    expect(hasHorizontalOverflow, `${name} ${locale} should not overflow horizontally`).toBe(false);
    const screenshot = await page.screenshot({ fullPage: true });
    await testInfo.attach(`${testInfo.project.name}-${name}-${locale}.png`, { body: screenshot, contentType: "image/png" });
    await page.screenshot({ path: testInfo.outputPath(`${testInfo.project.name}-${name}-${locale}.png`), fullPage: true });
  }

  await capture("ltr");
  await page.getByRole("button", { name: "Switch language to Arabic" }).click();
  await expect(page.locator("[lang][dir]").first()).toHaveAttribute("lang", "ar");
  await expect(page.locator("[lang][dir]").first()).toHaveAttribute("dir", "rtl");
  await capture("rtl");
}

test("staff can search, assign, filter, and deactivate a card", {
  tag: "@story:ADM-CARD-01 @domain:staff-inventory @risk:high @env:local @mutation:write",
}, async ({ page }, testInfo) => {
  const batchResponse = await page.request.post(`${workerOrigin}/admin/businesses/${businessId}/manufacturing/batches`, {
    headers: staffHeaders,
    data: { quantity: 1, idempotencyKey: `e2e-card-${crypto.randomUUID()}` },
  });
  expect(batchResponse.ok()).toBeTruthy();
  const batch = await batchResponse.json() as { batchId: string; batchCode: string };
  const inventoryResponse = await page.request.get(`${workerOrigin}/admin/businesses/${businessId}/cards?search=${batch.batchCode}`, {
    headers: { "x-local-test-staff": "test-admin" },
  });
  expect(inventoryResponse.ok()).toBeTruthy();
  const inventory = await inventoryResponse.json() as { cards: Array<{ cardId: string; serial: string }> };
  const card = inventory.cards[0];
  if (!card) throw new Error("Synthetic batch did not produce a card.");

  await openStaffRoute(page, "cards");
  await page.getByLabel("Search serial or batch").fill(card.serial);
  // The list shows the batch's first eight characters and the card's number.
  const shown = `${batch.batchCode.slice(6, 14)}-${card.serial.slice(-4)}`;
  const row = (state: string) => page.getByRole("button", { name: new RegExp(`${shown}.*${state}`) });
  await expect(row("Not in use")).toBeVisible();
  expect((await row("Not in use").boundingBox())?.height).toBeGreaterThanOrEqual(44);
  await row("Not in use").click();
  const sheet = page.getByRole("dialog");
  await sheet.getByRole("combobox", { name: "Page this card opens" }).click();
  await page.getByRole("option", { name: "Synthetic Profile", exact: true }).click();
  await sheet.getByLabel("Reason (kept in the record)").fill("E2E assignment");
  await sheet.getByRole("button", { name: "Assign card" }).click();
  await sheet.getByRole("button", { name: "Assign the card" }).click();
  await expect(row("Active")).toBeVisible();
  await expect(page.getByText(`Opens Synthetic Profile · batch ${batch.batchCode.slice(6, 14)}`)).toBeVisible();
  const stateFilter = page.getByRole("combobox", { name: "State" });
  await stateFilter.click();
  await page.getByRole("option", { name: "Active", exact: true }).click();
  await row("Active").click();
  await sheet.getByRole("button", { name: "Deactivate card" }).click();
  await expect(sheet).toContainText("Deactivate this card?");
  await sheet.getByLabel("Reason (kept in the record)").fill("E2E deactivation");
  await sheet.getByRole("button", { name: "Deactivate card", exact: true }).click();
  await expect(sheet).toBeHidden();
  await stateFilter.click();
  await page.getByRole("option", { name: "Deactivated", exact: true }).click();
  await expect(row("Deactivated")).toBeVisible();
  await captureLocaleEvidence(page, testInfo, "staff-cards");
});

test("staff can search manufacturing batches and download a manifest", {
  tag: "@story:ADM-MFG-01 @domain:staff-inventory @risk:normal @env:local @mutation:read",
}, async ({ page }, testInfo) => {
  const batchResponse = await page.request.post(`${workerOrigin}/admin/businesses/${businessId}/manufacturing/batches`, {
    headers: staffHeaders,
    data: { quantity: 2, idempotencyKey: `e2e-batch-${crypto.randomUUID()}` },
  });
  expect(batchResponse.ok()).toBeTruthy();
  const batch = await batchResponse.json() as { batchId: string; batchCode: string };

  await openStaffRoute(page, "manufacturing");
  await page.getByLabel("Search batches").fill(batch.batchCode);
  await expect(page.getByText(new RegExp(`${batch.batchCode} · 2 cards`))).toBeVisible();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download batch" }).click();
  expect((await download).suggestedFilename()).toBe(`${batch.batchCode}.zip`);
  await captureLocaleEvidence(page, testInfo, "staff-manufacturing");
});

test("staff can search business media and use page-scoped upload and delete controls", {
  tag: "@story:ADM-MEDIA-01 @domain:staff-media @risk:normal @env:local @mutation:write",
}, async ({ page }, testInfo) => {
  await openStaffRoute(page, "media");
  await page.getByRole("combobox", { name: "Upload target page" }).click();
  await page.getByRole("option", { name: /Synthetic Profile · \/synthetic-profile/ }).click();
  await page.getByRole("button", { name: "Set upload page" }).click();
  await expect(page.getByLabel("Search this business's media")).toBeVisible();

  await page.getByLabel("Image file").setInputFiles({
    name: "synthetic.avif", mimeType: "image/avif", buffer: Buffer.from(opaqueAvif, "base64"),
  });
  const upload = page.waitForResponse((response) => response.request().method() === "PUT" && /\/pages\/page-test-001\/media$/.test(response.url()));
  await page.getByRole("button", { name: "Upload private asset" }).click();
  const uploadResponse = await upload;
  expect(uploadResponse.status()).toBe(201);
  const asset = await uploadResponse.json() as { id: string };
  await expect(page.locator(`li[data-asset-id="${asset.id}"]`)).toBeVisible();
  const searchResponse = page.waitForResponse((response) => response.request().method() === "GET" && new RegExp(`/admin/businesses/${businessId}/media\\?search=${asset.id}`).test(response.url()));
  await page.getByLabel("Search this business's media").fill(asset.id);
  expect((await searchResponse).ok()).toBeTruthy();
  const assetRow = page.locator(`li[data-asset-id="${asset.id}"]`);
  await expect(assetRow).toBeVisible();
  await expect(assetRow).toContainText("Synthetic Profile");
  await expect(assetRow).toContainText("places used");
  await assetRow.getByRole("button", { name: "Delete" }).click();
  const confirmation = page.getByRole("alertdialog");
  await expect(confirmation).toContainText("Delete this photo?");
  await confirmation.getByRole("button", { name: "Delete photo", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Photo deleted." })).toBeVisible();
  await expect(assetRow).toHaveCount(0);
  await captureLocaleEvidence(page, testInfo, "staff-media");
});

test("staff can publish a schedule and confirm its cancellation", {
  tag: "@story:ADM-SCHEDULE-01 @domain:staff-schedules @risk:high @env:local @mutation:write",
}, async ({ page }, testInfo) => {
  const scheduleId = `e2e-schedule-${crypto.randomUUID()}`;
  // The list shows what a change says, not its id, so each run writes its own words.
  const notice = `Synthetic scheduled notice ${scheduleId.slice(-8)}`;
  const saveResponse = await page.request.put(`${workerOrigin}/admin/businesses/${businessId}/pages/${pageId}/schedules/${scheduleId}`, {
    headers: staffHeaders,
    data: {
      kind: "announcement", expectedRevision: 0, expectedGeneration: 0,
      timezone: "Africa/Cairo", allDay: false,
      draft: { message: { en: notice, ar: "إعلان تجريبي" } },
      idempotencyKey: `e2e-save-${crypto.randomUUID()}`,
    },
  });
  expect(saveResponse.ok()).toBeTruthy();

  await openStaffRoute(page, "schedules");
  await page.getByRole("combobox", { name: "Page" }).click();
  await page.getByRole("option", { name: /Synthetic Profile · \/synthetic-profile/ }).click();
  const schedule = page.locator("li").filter({ hasText: notice }).first();
  await expect(schedule).toBeVisible();
  // A change opens on its own screen, and Back returns to the list with the page still picked.
  await schedule.getByRole("button", { name: "Edit" }).click();
  await expect(page.getByRole("heading", { name: "Edit planned change" })).toBeVisible();
  await expect(page.getByLabel("Announcement in English")).toHaveValue(notice);
  await page.goBack();
  await page.getByRole("button", { name: "New planned change" }).click();
  await page.getByRole("button", { name: "Back to planned changes" }).click();
  await schedule.getByRole("button", { name: "Publish schedule" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Publish it" }).click();
  // It names no start, so publishing puts it live at once.
  await expect(schedule).toContainText(/· (live|scheduled)/i);

  await schedule.getByRole("button", { name: "Cancel schedule" }).click();
  const confirmation = page.getByRole("alertdialog");
  await expect(confirmation).toBeVisible();
  await confirmation.getByRole("button", { name: /cancel schedule/i }).click();
  await expect(schedule).toContainText(/· cancelled/i);
  await expect(schedule.getByRole("button", { name: "Cancel schedule" })).toHaveCount(0);
  await captureLocaleEvidence(page, testInfo, "staff-schedules");
});

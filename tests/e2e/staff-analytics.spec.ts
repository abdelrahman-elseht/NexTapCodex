import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { proxyLocalWorker } from "./local-worker";

const staffOrigin = "http://127.0.0.1:4193";
const businessId = "biz-test-001";
const businessPath = `/admin/businesses/${businessId}`;
const pagePath = `${businessPath}/pages/page-test-001`;
const reportPath = `${pagePath}/tracking/report`;

const selectedRangeDays = [
  { day: "2026-12-01", counts: [{ key: "action:whatsapp", count: 2 }, { key: "action:directions", count: 1 }] },
  { day: "2026-12-02", counts: [{ key: "action:phone", count: 4 }] },
];

function report(days: typeof selectedRangeDays) {
  return { timeZone: "Africa/Cairo", status: "available", countedThrough: "2026-12-02", days };
}

/** A business with one page, so the screen picks it, and the page's button names. */
async function onePage(page: Page) {
  await proxyLocalWorker(page, { "x-local-test-staff": "test-admin" });
  const json = (body: unknown) => ({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
  await page.route(`**${businessPath}/overview*`, (route) => route.fulfill(json({ pages: [{ pageId: "page-test-001", title: "Test", slug: "test-page", archivedAt: null }] })));
  await page.route(`**${pagePath}/tracking`, (route) => route.fulfill(json({ groups: [{ options: [
    { id: "whatsapp", kind: "action", label: { en: "WhatsApp", ar: "واتساب" } },
    { id: "phone", kind: "action", label: { en: "Phone", ar: "هاتف" } },
    { id: "directions", kind: "action", label: { en: "Directions", ar: "الاتجاهات" } },
  ] }] })));
}

test("staff reviews a page's taps day by day and exports them", {
  tag: "@story:ADM-ANALYTICS-01 @domain:staff-analytics @risk:normal @env:local @mutation:read",
}, async ({ page }) => {
  await onePage(page);
  const requests: Array<{ from: string | null; through: string | null }> = [];
  await page.route(`**${reportPath}*`, async (route) => {
    const url = new URL(route.request().url());
    requests.push({ from: url.searchParams.get("fromUtcDay"), through: url.searchParams.get("throughUtcDay") });
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(report(selectedRangeDays)) });
  });

  await page.goto(`${staffOrigin}/business/${businessId}/analytics`);
  await expect(page.getByRole("heading", { name: "Analytics" })).toBeVisible();
  // The last 7 days are filled in, so the report can be loaded straight away.
  await expect(page.getByLabel(/^From/)).not.toHaveValue("");
  await expect(page.getByRole("button", { name: "Load report" })).toBeEnabled();
  await page.getByLabel(/^From/).fill("2026-12-01");
  await page.locator("#analytics-through").fill("2026-12-02");
  await expect(page.getByRole("button", { name: "Load report" })).toBeEnabled();
  expect(requests).toHaveLength(0);
  await page.getByRole("button", { name: "Load report" }).click();

  await expect(page.getByText("WhatsApp: 2")).toBeVisible();
  await expect(page.getByText("Phone: 4")).toBeVisible();
  await expect(page.getByText("Directions: 1")).toBeVisible();
  await expect(page.getByRole("status")).toContainText("Page view counts are not available");
  expect(requests).toEqual([{ from: "2026-12-01", through: "2026-12-02" }]);

  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export CSV" }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe("taps-test-page-2026-12-01-2026-12-02.csv");
  const downloadPath = await download.path();
  if (!downloadPath) throw new Error("Analytics CSV download did not produce a file.");
  expect(await readFile(downloadPath, "utf8")).toBe(
    '\uFEFF"Day","Phone","WhatsApp","Directions"\r\n"2026-12-01","0","2","1"\r\n"2026-12-02","4","0","0"\r\n',
  );
});

test("staff can correct a reversed range, see an empty report, and retry a failed report", {
  tag: "@story:ADM-ANALYTICS-01 @domain:staff-analytics @risk:normal @env:local @mutation:read",
}, async ({ page }) => {
  await onePage(page);
  let retryRequested = false;
  const ranges: Array<{ from: string | null; through: string | null }> = [];
  await page.route(`**${reportPath}*`, async (route) => {
    const url = new URL(route.request().url());
    const range = { from: url.searchParams.get("fromUtcDay"), through: url.searchParams.get("throughUtcDay") };
    ranges.push(range);
    if (range.from === "2026-12-03" && range.through === "2026-12-03") {
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(report([])) });
      return;
    }
    if (!retryRequested) {
      await route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ error: "analytics_temporarily_unavailable" }) });
      return;
    }
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(report(selectedRangeDays)) });
  });

  await page.goto(`${staffOrigin}/business/${businessId}/analytics`);
  await page.getByLabel(/^From/).fill("2026-12-03");
  await page.locator("#analytics-through").fill("2026-12-02");
  await expect(page.getByRole("button", { name: "Load report" })).toBeDisabled();
  await page.locator("#analytics-through").fill("2026-12-03");
  await page.getByRole("button", { name: "Load report" }).click();
  await expect(page.getByText("No profile actions", { exact: true })).toBeVisible();
  await expect(page.getByText("No profile actions were recorded in this date range.")).toBeVisible();
  await expect(page.getByRole("status")).toContainText("Page view counts are not available");
  expect(ranges).toContainEqual({ from: "2026-12-03", through: "2026-12-03" });

  await page.getByLabel(/^From/).fill("2026-12-01");
  await page.locator("#analytics-through").fill("2026-12-02");
  await page.getByRole("button", { name: "Load report" }).click();
  await expect(page.getByRole("button", { name: "Retry" })).toBeVisible();
  await expect(page.getByRole("alert")).toBeVisible();
  retryRequested = true;
  await page.getByRole("button", { name: "Retry" }).click();
  await expect(page.getByText("WhatsApp: 2")).toBeVisible();
  expect(ranges).toContainEqual({ from: "2026-12-01", through: "2026-12-02" });
});

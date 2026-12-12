import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { proxyLocalWorker } from "./local-worker";

const staffOrigin = "http://127.0.0.1:4193";
const businessId = "biz-test-001";
const analyticsPath = `/admin/businesses/${businessId}/analytics`;
const unavailableViews = "cloudflare-web-analytics" as const;

const selectedRangeActions = [
  { utcDay: "2026-12-01", whatsapp: 2, phone: 0, directions: 1 },
  { utcDay: "2026-12-02", whatsapp: 0, phone: 4, directions: 0 },
];

function report(actions: typeof selectedRangeActions) {
  return { scope: "business-only-legacy", views: unavailableViews, actions };
}

test("staff reviews inclusive local analytics and exports the selected daily actions", {
  tag: "@story:ADM-ANALYTICS-01 @domain:staff-analytics @risk:normal @env:local @mutation:read",
}, async ({ page }) => {
  await proxyLocalWorker(page, { "x-local-test-staff": "test-admin" });
  const requests: Array<{ from: string | null; through: string | null }> = [];
  await page.route(`**${analyticsPath}*`, async (route) => {
    const url = new URL(route.request().url());
    requests.push({ from: url.searchParams.get("fromUtcDay"), through: url.searchParams.get("throughUtcDay") });
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(report(selectedRangeActions)) });
  });

  await page.goto(`${staffOrigin}/business/${businessId}/analytics`);
  await expect(page.getByRole("heading", { name: "Analytics" })).toBeVisible();
  // The last 7 days are filled in, so the report can be loaded straight away.
  await expect(page.getByLabel(/^From/)).not.toHaveValue("");
  await expect(page.getByRole("button", { name: "Load report" })).toBeEnabled();
  await page.getByLabel(/^From/).fill("2026-12-01");
  await page.getByLabel(/^To/).fill("2026-12-02");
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
  expect(download.suggestedFilename()).toBe("profile-actions-2026-12-01-2026-12-02.csv");
  const downloadPath = await download.path();
  if (!downloadPath) throw new Error("Analytics CSV download did not produce a file.");
  expect(await readFile(downloadPath, "utf8")).toBe(
    '"UTC day","WhatsApp","Phone","Directions"\r\n"2026-12-01","2","0","1"\r\n"2026-12-02","0","4","0"\r\n',
  );
});

test("staff can correct a reversed range, see an empty report, and retry a failed report", {
  tag: "@story:ADM-ANALYTICS-01 @domain:staff-analytics @risk:normal @env:local @mutation:read",
}, async ({ page }) => {
  await proxyLocalWorker(page, { "x-local-test-staff": "test-admin" });
  let retryRequested = false;
  const ranges: Array<{ from: string | null; through: string | null }> = [];
  await page.route(`**${analyticsPath}*`, async (route) => {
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
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(report(selectedRangeActions)) });
  });

  await page.goto(`${staffOrigin}/business/${businessId}/analytics`);
  await page.getByLabel(/^From/).fill("2026-12-03");
  await page.getByLabel(/^To/).fill("2026-12-02");
  await expect(page.getByRole("button", { name: "Load report" })).toBeDisabled();
  await page.getByLabel(/^To/).fill("2026-12-03");
  await page.getByRole("button", { name: "Load report" }).click();
  await expect(page.getByText("No profile actions", { exact: true })).toBeVisible();
  await expect(page.getByText("No profile actions were recorded in this date range.")).toBeVisible();
  await expect(page.getByRole("status")).toContainText("Page view counts are not available");
  expect(ranges).toContainEqual({ from: "2026-12-03", through: "2026-12-03" });

  await page.getByLabel(/^From/).fill("2026-12-01");
  await page.getByLabel(/^To/).fill("2026-12-02");
  await page.getByRole("button", { name: "Load report" }).click();
  await expect(page.getByRole("button", { name: "Retry" })).toBeVisible();
  await expect(page.getByRole("alert")).toBeVisible();
  retryRequested = true;
  await page.getByRole("button", { name: "Retry" }).click();
  await expect(page.getByText("WhatsApp: 2")).toBeVisible();
  expect(ranges).toContainEqual({ from: "2026-12-01", through: "2026-12-02" });
});

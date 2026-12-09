import { expect, test } from "@playwright/test";
import { proxyLocalWorker } from "./local-worker";

const workerOrigin = "http://127.0.0.1:8787";

test("owner workspace uses the exact verified synthetic identity and scoped membership", {
  tag: "@story:AUTH-01 @story:AUTH-03 @story:ADM-BIZ-01 @domain:owner @risk:high @env:local @mutation:read",
}, async ({ page }, testInfo) => {
  await proxyLocalWorker(page, {
    "x-local-test-owner": "phase2-owner",
    "x-local-test-owner-email": "owner@example.test",
  });
  await page.goto("http://127.0.0.1:4194/owner/businesses/biz-test-001/pages/page-test-001/overview");
  const ownerMain = page.getByTestId("owner-main");
  await expect(ownerMain).toBeVisible();
  await expect(ownerMain).toHaveAttribute("data-page", "owner-overview");
  await expect(page.locator('div[dir="ltr"]')).toBeVisible();
  if (testInfo.project.name !== "mobile-chromium") await page.getByRole("button", { name: "Toggle navigation" }).click();

  await page.getByRole("button", { name: "العربية" }).click();
  await expect(page.locator('div[dir="rtl"]')).toBeVisible();
  await expect(page.getByTestId("owner-main")).toBeVisible();
  const rtlShot = await page.screenshot({ fullPage: true });
  await testInfo.attach(`${testInfo.project.name}-owner-overview-rtl.png`, { body: rtlShot, contentType: "image/png" });
  await page.screenshot({ path: testInfo.outputPath(`${testInfo.project.name}-owner-overview-rtl.png`), fullPage: true });

  await page.getByRole("button", { name: "English" }).click();
  await expect(page.locator('div[dir="ltr"]')).toBeVisible();
  const image = await page.screenshot({ fullPage: true });
  await testInfo.attach(`${testInfo.project.name}-owner-overview.png`, { body: image, contentType: "image/png" });
  await page.screenshot({ path: testInfo.outputPath(`${testInfo.project.name}-owner-overview-ltr.png`), fullPage: true });

  const wrongEmail = await page.request.get("http://127.0.0.1:8787/owner/businesses/biz-test-001/pages/page-test-001/draft", {
    headers: { "x-local-test-owner": "phase2-owner", "x-local-test-owner-email": "other@example.test" },
  });
  expect(wrongEmail.status()).toBe(403);

  const wrongBusiness = await page.request.get("http://127.0.0.1:8787/owner/businesses/ungranted/pages/page-test-001/draft", {
    headers: { "x-local-test-owner": "phase2-owner", "x-local-test-owner-email": "owner@example.test" },
  });
  expect(wrongBusiness.status()).toBe(400);
  await page.unrouteAll({ behavior: "wait" });
});

test("owner access landing explains verified-email assurance instead of accepting invitation codes", {
  tag: "@story:AUTH-01 @domain:authentication @risk:high @env:local @mutation:read",
}, async ({ page }) => {
  await page.goto("http://127.0.0.1:4194/");
  await expect(page.getByTestId("owner-access")).toContainText("Use the verified email associated with your business access.");
  await expect(page.getByRole("button", { name: "Open workspace" })).toHaveCount(0);
});

test("owner discovers permitted business pages and can retry a failed access check", {
  tag: "@story:AUTH-01 @story:ADM-BIZ-01 @domain:owner-discovery @risk:high @env:local @mutation:read",
}, async ({ page }) => {
  const identityHeaders = {
    "x-local-test-owner": "phase2-owner",
    "x-local-test-owner-email": "owner@example.test",
  };
  const directDiscovery = await page.request.get(`${workerOrigin}/owner/discovery`, { headers: identityHeaders });
  expect(directDiscovery.status()).toBe(200);
  const directData = await directDiscovery.json() as { businesses: Array<{ businessId: string; name: string; pages: Array<{ pageId: string; title: string }> }> };
  expect(directData.businesses).toEqual(expect.arrayContaining([
    expect.objectContaining({
      businessId: "biz-test-001",
      name: "Synthetic Local Business",
      pages: expect.arrayContaining([expect.objectContaining({ pageId: "page-test-001", title: "Synthetic Profile" })]),
    }),
  ]));

  await proxyLocalWorker(page, {
    ...identityHeaders,
  });
  let allowDiscovery = false;
  let initialRequests = 0;
  let interceptedDiscovery: { businesses: Array<{ businessId: string; name: string; pages: Array<{ pageId: string; title: string }> }> } | undefined;
  await page.route("**/owner/discovery", async (route) => {
    if (!allowDiscovery) {
      initialRequests += 1;
      await route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ error: "discovery_unavailable" }) });
      return;
    }
    interceptedDiscovery = directData;
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(directData) });
  });

  await page.goto("http://127.0.0.1:4194/");
  const discovery = page.getByTestId("owner-discovery");
  await expect(discovery).toBeVisible();

  await expect(discovery.getByRole("alert")).toBeVisible();
  await expect.poll(() => initialRequests).toBeGreaterThanOrEqual(2);
  allowDiscovery = true;
  const successfulDiscovery = page.waitForResponse((response) =>
    new URL(response.url()).pathname === "/owner/discovery" && response.status() === 200,
  );
  await page.getByRole("button", { name: "Retry access check" }).click();
  expect((await successfulDiscovery).status()).toBe(200);
  expect(interceptedDiscovery?.businesses).toEqual(directData.businesses);
  await expect(page.getByRole("button", { name: "Choose business" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Choose page" })).toBeDisabled();

  await page.getByRole("button", { name: "Choose business" }).click();
  await page.getByRole("menuitem", { name: /Synthetic Local Business/ }).click();
  await page.getByRole("button", { name: "Choose page" }).click();
  await page.getByRole("menuitem", { name: /Synthetic Profile/ }).click();
  await page.getByRole("button", { name: "Open workspace" }).click();
  await expect(page).toHaveURL(/\/owner\/businesses\/biz-test-001\/pages\/page-test-001\/overview$/);
  await expect(page.getByTestId("owner-main")).toHaveAttribute("data-page", "owner-overview");
  await page.unrouteAll({ behavior: "wait" });
});

test("owner discovery shows an explicit empty-access state", {
  tag: "@story:AUTH-03 @story:ADM-BIZ-01 @domain:owner-discovery @risk:normal @env:local @mutation:read",
}, async ({ page }) => {
  await proxyLocalWorker(page, {
    "x-local-test-owner": "phase2-owner",
    "x-local-test-owner-email": "owner@example.test",
  });
  await page.route("**/owner/discovery", (route) => route.fulfill({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify({ businesses: [], isLocalDemoOwner: false }),
  }));
  await page.goto("http://127.0.0.1:4194/");
  await expect(page.getByTestId("owner-discovery").getByText("No business pages are assigned to this account")).toBeVisible();
  await expect(page.getByRole("button", { name: "Open workspace" })).toBeHidden();
  await page.unrouteAll({ behavior: "wait" });
});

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
  // A signed-out owner gets the emailed-code sign-in: it asks for the invited email only, never for an invitation code.
  await expect(page.getByTestId("owner-sign-in")).toContainText("Use the email address your invitation was sent to.");
  await expect(page.getByRole("textbox", { name: "Your email" })).toBeVisible();
  await expect(page.getByRole("textbox")).toHaveCount(1);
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
  // One business with one page opens at once; the chooser shows only where there is a choice, so this answer adds a second
  // business and a second page to the real one.
  const business = directData.businesses.find((entry) => entry.businessId === "biz-test-001")!;
  const withChoice = { ...directData, businesses: [
    { ...business, pages: [...business.pages, { ...business.pages[0]!, pageId: "page-test-second", title: "Second Synthetic Branch" }] },
    { ...business, businessId: "biz-test-second", name: "Second Synthetic Shop", pages: [{ ...business.pages[0]!, pageId: "page-test-other", title: "Other Synthetic Page" }] },
  ] };
  let allowDiscovery = false;
  let initialRequests = 0;
  let interceptedDiscovery: { businesses: Array<{ businessId: string; name: string; pages: Array<{ pageId: string; title: string }> }> } | undefined;
  await page.route("**/owner/discovery", async (route) => {
    if (!allowDiscovery) {
      initialRequests += 1;
      await route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ error: "discovery_unavailable" }) });
      return;
    }
    interceptedDiscovery = withChoice;
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(withChoice) });
  });

  await page.goto("http://127.0.0.1:4194/");
  const discovery = page.getByTestId("owner-discovery");
  await expect(discovery).toBeVisible();

  await expect(discovery.getByRole("alert")).toBeVisible();
  // Screens that ask at the same moment share one discovery request (apps/owner/api.ts).
  expect(initialRequests).toBe(1);
  allowDiscovery = true;
  const successfulDiscovery = page.waitForResponse((response) =>
    new URL(response.url()).pathname === "/owner/discovery" && response.status() === 200,
  );
  await page.getByRole("button", { name: "Try again" }).click();
  expect((await successfulDiscovery).status()).toBe(200);
  expect(interceptedDiscovery?.businesses).toEqual(withChoice.businesses);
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
  await expect(page.getByTestId("owner-discovery").getByText("Sign in with the email your invitation was sent to.")).toBeVisible();
  await expect(page.getByText("This email has no business yet")).toBeVisible();
  await expect(page.getByRole("button", { name: "Open workspace" })).toBeHidden();
  await page.unrouteAll({ behavior: "wait" });
});

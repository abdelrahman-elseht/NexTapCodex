import { expect, test } from "@playwright/test";
import { proxyLocalWorker } from "./local-worker";

test("granted staff member searches the business directory in English and Arabic", {
  tag: "@story:ADM-BIZ-01 @story:ADM-BIZ-02 @domain:staff @risk:normal @env:local @mutation:read",
}, async ({ page }, testInfo) => {
  await proxyLocalWorker(page, { "x-local-test-staff": "test-admin" });
  await page.goto("http://127.0.0.1:4193/");

  const search = page.locator("#staff-business-search");
  await expect(search).toBeVisible();
  if (testInfo.project.name !== "mobile-chromium") await page.getByRole("button", { name: "Toggle navigation" }).click();
  await search.fill("Synthetic Local Business");
  await expect(page.getByRole("link", { name: /Synthetic Local Business/ })).toBeVisible();
  await search.fill("no matching synthetic business");
  await expect(page.getByText("No matching businesses")).toBeVisible();
  await search.fill("Synthetic Local Business");

  await page.getByRole("button", { name: "Switch language to Arabic" }).click();
  await expect(page.locator('div[dir="rtl"]')).toBeVisible();
  await expect(page.getByRole("link", { name: /Synthetic Local Business/ })).toBeVisible();
  const arabicShot = await page.screenshot({ fullPage: true });
  await testInfo.attach(`${testInfo.project.name}-staff-directory-rtl.png`, { body: arabicShot, contentType: "image/png" });
  await page.screenshot({ path: testInfo.outputPath(`${testInfo.project.name}-staff-directory-rtl.png`), fullPage: true });

  await page.getByRole("button", { name: "Switch language to English" }).click();
  await expect(page.locator('div[dir="ltr"]')).toBeVisible();
  await page.getByRole("link", { name: /Synthetic Local Business/ }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("staff-business-context")).toHaveAttribute("data-business-id", "biz-test-001");

  const image = await page.screenshot({ fullPage: true });
  await testInfo.attach(`${testInfo.project.name}-staff-directory-ltr.png`, { body: image, contentType: "image/png" });
  await page.screenshot({ path: testInfo.outputPath(`${testInfo.project.name}-staff-directory-ltr.png`), fullPage: true });
  expect(await page.emulateMedia({ reducedMotion: "reduce" }).then(() => page.evaluate(() => matchMedia("(prefers-reduced-motion: reduce)").matches))).toBe(true);
  await page.unrouteAll({ behavior: "wait" });
});

test("staff role and business grant enforce read-only auditor access", {
  tag: "@story:AUTH-04 @story:ADM-BIZ-02 @domain:authorization @risk:high @env:local @mutation:read",
}, async ({ request }) => {
  const url = "http://127.0.0.1:8787/admin/businesses/biz-test-001/overview";
  const anonymous = await request.get(url);
  expect(anonymous.status()).toBe(401);

  const grantedAdmin = await request.get(url, { headers: { "x-local-test-staff": "test-admin" } });
  expect(grantedAdmin.status()).toBe(200);

  const auditorRead = await request.get(url, { headers: { "x-local-test-staff": "test-auditor" } });
  expect(auditorRead.status()).toBe(200);

  const auditorWrite = await request.post("http://127.0.0.1:8787/admin/businesses/biz-test-001/pages", {
    headers: { "x-local-test-staff": "test-auditor", "content-type": "application/json" },
    data: { pageId: "e2e-auditor-denied", title: "Denied", slug: "e2e-auditor-denied", language: "en", templateId: "profile-default", initialProfile: {} },
  });
  expect(auditorWrite.status()).toBe(403);
});

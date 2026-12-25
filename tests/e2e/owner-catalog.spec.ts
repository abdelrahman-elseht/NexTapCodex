import { expect, test } from "@playwright/test";
import { proxyLocalWorker } from "./local-worker";

test("owner can add a bilingual product with an optional price to the catalog draft", {
  tag: "@domain:owner-catalog @risk:normal @env:local @mutation:write",
}, async ({ page }, testInfo) => {
  const suffix = testInfo.project.name.startsWith("mobile") ? "mobile" : "desktop";
  const title = `Mint tea ${suffix}`;
  await proxyLocalWorker(page, {
    "x-local-test-owner": "phase2-owner",
    "x-local-test-owner-email": "owner@example.test",
  });
  await page.goto("http://127.0.0.1:4194/owner/businesses/biz-test-001/pages/page-test-001/catalog");
  const main = page.getByTestId("owner-main");
  await expect(main).toHaveAttribute("data-page", "owner-catalog");
  await main.getByRole("button", { name: "Add", exact: true }).click();
  const addProductForm = main.getByRole("form", { name: "Add product" });

  await addProductForm.getByLabel("Product code").fill(`owner-added-tea-${suffix}`);
  await addProductForm.getByLabel("English title").fill(title);
  await addProductForm.getByLabel("Arabic title").fill("شاي بالنعناع");
  await addProductForm.getByLabel("Price (optional)").fill("2.75");
  const saved = page.waitForResponse((response) =>
    new URL(response.url()).pathname.endsWith("/catalog") && response.request().method() === "PUT",
  );
  await page.getByRole("button", { name: "Add product" }).click();
  expect((await saved).ok()).toBeTruthy();
  await expect(main.getByText(title, { exact: true })).toBeVisible();
  await expect(main.getByRole("status")).toContainText("Product added to the catalog draft");
  await page.unrouteAll({ behavior: "wait" });
});

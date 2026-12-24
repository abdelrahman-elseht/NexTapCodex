import { expect, test } from "@playwright/test";
import { proxyLocalWorker } from "./local-worker";

// The Media screen is a library only: photos are added from the item, cover, logo or gallery they belong to, so they get
// that spot's crop. Here the owner sees what each photo is for and deletes photos the page no longer uses.
test("owner media library names each photo's use and deletes an unused photo", {
  tag: "@domain:owner-media @risk:normal @env:local @mutation:write",
}, async ({ page }) => {
  await proxyLocalWorker(page, {
    "x-local-test-owner": "phase2-owner",
    "x-local-test-owner-email": "owner@example.test",
  });
  const assets = [
    { id: "used-item", contentType: "image/avif", byteLength: 9_000, referencesCount: 1, width: 350, height: 440 },
    { id: "unused-old", contentType: "image/jpeg", byteLength: 40_000, referencesCount: 0, width: 1200, height: 900 },
  ];
  let deleted = "";
  // The screen's own address ends the same way as its data request, so only the data request is answered here.
  await page.route("**/pages/page-test-001/media", (route) => route.request().method() === "GET" && !route.request().isNavigationRequest()
    ? route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ assets }) })
    : route.fallback());
  await page.route("**/pages/page-test-001/media/*", (route) => {
    if (route.request().method() !== "DELETE") return route.fallback();
    deleted = new URL(route.request().url()).pathname.split("/").pop() ?? "";
    return route.fulfill({ status: 204 });
  });
  await page.goto("http://127.0.0.1:4194/owner/businesses/biz-test-001/pages/page-test-001/media");
  const main = page.getByTestId("owner-main");
  await expect(main).toHaveAttribute("data-page", "owner-media");
  await expect(main.locator('input[type="file"]')).toHaveCount(0);
  await expect(main.getByText("Item photo", { exact: true })).toBeVisible();
  await expect(main.getByText("Older upload (no fixed spot)", { exact: true })).toBeVisible();
  // Only the unused photo can be deleted.
  await expect(main.getByRole("button", { name: "Delete" })).toHaveCount(1);
  page.once("dialog", (dialog) => void dialog.accept());
  await main.getByRole("button", { name: "Delete" }).click();
  await expect(page.getByText("Photo deleted.", { exact: true })).toBeVisible();
  expect(deleted).toBe("unused-old");
  await expect(main.getByText("Older upload (no fixed spot)", { exact: true })).toHaveCount(0);
});

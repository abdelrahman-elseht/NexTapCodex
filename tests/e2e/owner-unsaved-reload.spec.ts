// A change in "Name, logo and cover" that the server has not taken is not dropped in silence by a reload or a closed tab:
// the page asks the browser to warn. Synthetic local owner data only.
import { expect, test, type Page } from "@playwright/test";
import { pickTemplateOnce, proxyLocalWorker } from "./local-worker";

const ownerIdentity = { "x-local-test-owner": "phase2-owner", "x-local-test-owner-email": "owner@example.test" };
const screenUrl = "http://127.0.0.1:4194/owner/businesses/biz-test-001/pages/page-test-001/pages?view=identity";

/** What a reload or closing the tab would do: true when the browser is asked to warn first. */
const wouldWarn = (page: Page) => page.evaluate(() => {
  const event = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
});

test.beforeEach(async ({ page }) => {
  await pickTemplateOnce(page, ownerIdentity);
  await proxyLocalWorker(page, ownerIdentity);
  await page.route(/\/@(fs|vite|id)\//, (route) => route.continue());
});

test("a name that is typed or failed to save warns before the page is left", { tag: "@domain:owner-pages @risk:normal @env:local @mutation:write" }, async ({ page }) => {
  let cut = true;
  await page.route(/\/sections\/profile-view$/, (route) => (cut && route.request().method() === "PUT" ? route.abort("failed") : route.fallback()));
  await page.goto(screenUrl);
  const screen = page.getByTestId("page-identity");
  await screen.locator('[data-help="identity.name"]').click();
  expect(await wouldWarn(page)).toBe(false);

  const box = screen.locator('[data-help="identity.name-box"]');
  await box.fill(`Unsaved Cafe ${Date.now() % 10000}`);
  expect(await wouldWarn(page)).toBe(true);
  await box.press("Enter");
  await expect(screen.getByText("Not saved yet")).toBeVisible();
  expect(await wouldWarn(page)).toBe(true);

  cut = false;
  await screen.getByRole("button", { name: "Try again" }).click();
  await expect(screen.getByText("Not saved yet")).toBeHidden();
  await expect.poll(() => wouldWarn(page)).toBe(false);
});

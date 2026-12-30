import { expect, test } from "@playwright/test";
import { proxyLocalWorker } from "./local-worker";

const worker = "http://127.0.0.1:8787";
const owner = { "x-local-test-owner": "phase2-owner", "x-local-test-owner-email": "owner@example.test" };
const staff = { "x-local-test-staff": "test-admin" };
const tierUrl = `${worker}/admin/businesses/biz-test-001/plan-tier`;
// Tap counts come with Pro (owner, 2026-12-30): without it the owner sees the lock, and the page sends nothing.
let restoreTier: number | undefined;
let restorePro: boolean | undefined;

// Runs even when the test times out, so the shared synthetic business keeps its seeded tier for later specs.
test.afterEach(async ({ request }) => {
  if (restoreTier === undefined) return;
  const current = await (await request.get(tierUrl, { headers: staff })).json() as { revision: number };
  const restored = await request.put(tierUrl, { headers: staff, data: { tier: restoreTier, pro: restorePro, reason: "E2E restore", expectedRevision: current.revision } });
  expect(restored.status()).toBe(200);
  restoreTier = undefined;
});

test("without Pro the owner sees which tier adds tap counts and the page counts nothing", { tag: "@domain:analytics @risk:medium @env:local @mutation:write" }, async ({ page, request }) => {
  test.slow();
  const tierResponse = await request.get(tierUrl, { headers: staff });
  expect(tierResponse.status()).toBe(200);
  const before = await tierResponse.json() as { tier: number; pro: boolean; revision: number };
  const pinned = await request.put(tierUrl, { headers: staff, data: { tier: 1, pro: false, reason: "E2E tap counts not in plan", expectedRevision: before.revision } });
  expect(pinned.status()).toBe(200);
  restoreTier = before.tier;
  restorePro = before.pro;
  await proxyLocalWorker(page, owner);
  await page.goto("http://127.0.0.1:4194/owner/businesses/biz-test-001/pages/page-test-001/analytics");
  // The old address moves to "Page presses", a part of Sales (docs/specs/ui-refactor/ANALYTICS_SCREEN.md).
  await expect(page).toHaveURL(/\/order-history#sales\/presses$/, { timeout: 20_000 });
  const main = page.getByTestId("owner-main");
  await expect(main).toHaveAttribute("data-page", "owner-order-history");
  await expect(main.getByTestId("owner-analytics-not-in-plan")).toContainText("Tap counts come with tier 1", { timeout: 20_000 });
  await expect(main.getByRole("checkbox")).toHaveCount(0);

  await page.goto(`${worker}/local/live/b/synthetic-profile`);
  const profileActions = page.locator("a[href^='tel:'], a[href^='https://wa.me/'], a[href*='maps']").filter({ visible: true });
  const workerRequests: string[] = [];
  page.on("request", (requestEvent) => { if (requestEvent.url().startsWith(`${worker}/`)) workerRequests.push(requestEvent.url()); });
  // Keep the page on the profile: cancel link navigation after the page's own click handlers run,
  // so every action is exercised and any tracking beacon would still be observed.
  await page.evaluate(() => document.addEventListener("click", (event) => {
    if (event.target instanceof Element && event.target.closest("a")) event.preventDefault();
  }));
  const count = await profileActions.count();
  expect(count).toBeGreaterThan(0);
  // A tap can open a sheet over the page (the rest of the page is then inert), so close any open layer first and fire the
  // click on the link itself: the page's own click handlers still run, and the listener above still stops navigation.
  for (let i = 0; i < count; i++) {
    await page.keyboard.press("Escape");
    await profileActions.nth(i).dispatchEvent("click");
  }
  await expect.poll(() => workerRequests.filter((url) => /tracking|analytics|\/api\/taps/.test(url)).length).toBe(0);
  await page.unrouteAll({ behavior: "wait" });
});

import { expect, test } from "@playwright/test";
import { proxyLocalWorker } from "./local-worker";

const worker = "http://127.0.0.1:8787";
const owner = { "x-local-test-owner": "phase2-owner", "x-local-test-owner-email": "owner@example.test" };
const staff = { "x-local-test-staff": "test-admin" };
const tierUrl = `${worker}/admin/businesses/biz-test-001/plan-tier`;
// Tier 1 caps tracking at 3; the synthetic page offers more options than that, so the cap is reachable.
const cap = 3;
let restoreTier: number | undefined;

// Runs even when the test times out, so the shared synthetic business keeps its seeded tier for later specs.
test.afterEach(async ({ request }) => {
  if (restoreTier === undefined) return;
  const current = await (await request.get(tierUrl, { headers: staff })).json() as { revision: number };
  const restored = await request.put(tierUrl, { headers: staff, data: { tier: restoreTier, reason: "E2E restore", expectedRevision: current.revision } });
  expect(restored.status()).toBe(200);
  restoreTier = undefined;
});

test("owner tracking selections respect the plan cap and profile views remain unavailable", { tag: "@domain:analytics @risk:medium @env:local @mutation:write" }, async ({ page, request }) => {
  test.slow();
  const tierResponse = await request.get(tierUrl, { headers: staff });
  expect(tierResponse.status()).toBe(200);
  const before = await tierResponse.json() as { tier: number; revision: number };
  const pinned = await request.put(tierUrl, { headers: staff, data: { tier: 1, reason: "E2E tracking cap", expectedRevision: before.revision } });
  expect(pinned.status()).toBe(200);
  restoreTier = before.tier;
  await proxyLocalWorker(page, owner);
  await page.goto("http://127.0.0.1:4194/owner/businesses/biz-test-001/pages/page-test-001/analytics");
  const main = page.getByTestId("owner-main");
  await expect(main).toHaveAttribute("data-page", "owner-analytics");
  const settings = main.locator('[data-slot="card"]').first();
  await expect(settings.getByRole("button", { name: "Save tracking" })).toBeVisible({ timeout: 20_000 });
  await expect(settings.getByText(new RegExp(`\\d+ of ${cap} selected`))).toBeVisible();
  const checkboxes = settings.getByRole("checkbox");
  expect(await checkboxes.count()).toBeGreaterThan(cap);
  const save = settings.getByRole("button", { name: "Save tracking" });
  // The DB is shared across projects, so pick a selection that differs from the saved one; Save stays disabled otherwise.
  const savedFirst = await Promise.all(Array.from({ length: cap + 1 }, (_, i) => checkboxes.nth(i).isChecked()));
  const start = savedFirst.slice(0, cap).every(Boolean) && !savedFirst[cap] ? 1 : 0;
  for (const checkbox of await checkboxes.all()) if (await checkbox.isChecked()) await checkbox.uncheck();
  for (let i = start; i < start + cap; i++) await checkboxes.nth(i).check();
  await expect(settings.getByText(`${cap} of ${cap} selected`)).toBeVisible();
  await expect(settings.getByRole("alert")).toContainText("You reached your plan's tracking limit.");
  await expect(checkboxes.nth(start === 0 ? cap : 0)).toBeDisabled();
  await save.click();
  await expect(settings.getByRole("status")).toContainText("Tracking saved", { timeout: 20_000 });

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
  for (let i = 0; i < count; i++) await profileActions.nth(i).click({ noWaitAfter: true });
  await expect.poll(() => workerRequests.filter((url) => /tracking|analytics/.test(url)).length).toBe(0);
  await page.unrouteAll({ behavior: "wait" });
});

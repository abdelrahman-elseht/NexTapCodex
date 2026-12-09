import { expect, test } from "@playwright/test";
import { proxyLocalWorker } from "./local-worker";

const worker = "http://127.0.0.1:8787";
const owner = { "x-local-test-owner": "phase2-owner", "x-local-test-owner-email": "owner@example.test" };

test("approved canonical URL retains its alias and a colliding slug leaves state unchanged", { tag: "@story:MIG-16 @domain:url-management @risk:high @env:local @mutation:write" }, async ({ page, request }) => {
  await proxyLocalWorker(page, owner);
  const base = "http://127.0.0.1:4194/owner/businesses/biz-test-001/pages/page-test-001/requests";
  const candidate = `e2e-alias-${Date.now()}`;
  await page.goto(base);
  await page.getByLabel("Proposed URL name").fill(candidate);
  await page.getByLabel("Reason").fill("Verify canonical URL and retained alias.");
  await page.getByRole("button", { name: "Send request" }).click();
  await expect(page.getByRole("status").filter({ hasText: "URL change request sent." })).toBeVisible();
  const before = await request.get(`${worker}/admin/businesses/biz-test-001/overview`, { headers: { "x-local-test-staff": "test-admin" } });
  const beforeData = await before.json() as { pages: Array<{ pageId: string; draftRevision: number }> };
  const revision = beforeData.pages.find((entry) => entry.pageId === "page-test-001")!.draftRevision;
  await page.unrouteAll({ behavior: "wait" });
  await proxyLocalWorker(page, { "x-local-test-staff": "test-admin" });
  await page.goto("http://127.0.0.1:4193/business/biz-test-001/slug-review");
  const row = page.locator("li").filter({ hasText: candidate });
  await row.getByRole("button", { name: "Select request" }).click();
  await page.getByLabel("Current page revision").fill(String(revision));
  await page.getByLabel("Decision reason").fill("Approve alias coverage check.");
  await page.getByRole("button", { name: "Approve request" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Request approved." })).toBeVisible();
  for (const slug of [candidate, "synthetic-profile"]) {
    const response = await request.get(`${worker}/local/live/b/${slug}`);
    expect(response.status()).toBe(200);
    expect(await response.text()).toContain("Synthetic Profile");
  }

  await page.unrouteAll({ behavior: "wait" });
  await proxyLocalWorker(page, owner);
  await page.goto(base);
  await page.getByLabel("Proposed URL name").fill("synthetic-profile");
  await page.getByLabel("Reason").fill("This slug is already in use.");
  await page.getByRole("button", { name: "Send request" }).click();
  await expect(page.getByRole("alert")).toContainText(/already|available|used|exists/i);
  const unchanged = await request.get(`${worker}/admin/businesses/biz-test-001/overview`, { headers: { "x-local-test-staff": "test-admin" } });
  const pages = (await unchanged.json() as { pages: Array<{ pageId: string; slug: string }> }).pages;
  expect(pages.find((entry) => entry.pageId === "page-test-001")?.slug).toBe(candidate);
  await page.unrouteAll({ behavior: "wait" });
});

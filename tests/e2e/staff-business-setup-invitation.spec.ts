import { expect, test } from "@playwright/test";
import { proxyLocalWorker } from "./local-worker";

test("business setup retries a partially failed owner invitation without recreating the page", {
  tag: "@story:ADM-BIZ-01 @domain:staff @risk:normal @env:local @mutation:write",
}, async ({ page }) => {
  await proxyLocalWorker(page, { "x-local-test-staff": "test-admin" });
  let invitationAttempts = 0;
  const inviteRequests: Array<{ key: string | undefined; revision: string | undefined }> = [];
  const createdBusinesses: string[] = [];
  const createdPages: string[] = [];
  page.on("request", (request) => {
    const path = new URL(request.url()).pathname;
    if (request.method() === "POST" && path === "/admin/businesses") createdBusinesses.push(path);
    if (request.method() === "POST" && /^\/admin\/businesses\/[^/]+\/pages$/.test(path)) createdPages.push(path);
  });
  await page.route("**/admin/businesses/*/owner-invitations", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    invitationAttempts += 1;
    inviteRequests.push({ key: route.request().headers()["idempotency-key"], revision: route.request().headers()["x-expected-grant-revision"] });
    if (invitationAttempts === 1) {
      return route.fulfill({ status: 201, contentType: "application/json", body: JSON.stringify({ data: { invitationId: "invite-partial", grantRevision: 2, expiresAt: "2026-12-12T00:00:00.000Z", deliveryStatus: "failed", deliveryError: "delivery_unavailable" } }) });
    }
    return route.fulfill({ status: 201, contentType: "application/json", body: JSON.stringify({ data: { invitationId: "invite-partial", grantRevision: 2, expiresAt: "2026-12-12T00:00:00.000Z", deliveryStatus: "sent" } }) });
  });
  await page.goto("http://127.0.0.1:4193/");
  await page.getByRole("button", { name: "New business" }).click();

  await page.getByLabel("Business name").fill(`Invitation Setup ${Date.now()}`);
  await page.locator("#new-business-type").selectOption({ index: 1 });
  await page.getByLabel("Page name").fill("Main page");
  await page.getByLabel("Page address").fill(`invite-setup-${Math.random().toString(36).slice(2, 9)}`);
  await page.locator("#new-business summary").click();
  await page.locator("#new-business-timezone").fill("Africa/Cairo");
  await page.getByLabel("Owner email (optional)").fill("owner@example.test");
  await page.getByRole("button", { name: "Create business and page" }).click();

  await expect(page.getByRole("status")).toContainText("the invitation is recorded, but email delivery is unconfirmed");
  await expect(page.getByRole("button", { name: "Retry owner invitation" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("button", { name: "Retry owner invitation" })).toBeVisible();
  await page.getByRole("button", { name: "Retry owner invitation" }).click();

  await expect(page.getByRole("status")).toHaveText("Business and main page created; owner invitation sent.");
  expect(createdBusinesses).toHaveLength(1);
  expect(createdPages).toHaveLength(1);
  expect(invitationAttempts).toBe(2);
  expect(inviteRequests[0]?.key).toBeTruthy();
  expect(inviteRequests[1]?.key).toBe(inviteRequests[0]?.key);
  expect(inviteRequests.map((request) => request.revision)).toEqual(["1", "1"]);
});

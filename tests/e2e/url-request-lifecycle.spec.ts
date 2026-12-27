import { expect, test } from "@playwright/test";
import { proxyLocalWorker } from "./local-worker";

const workerOrigin = "http://127.0.0.1:8787";
const ownerIdentity = {
  "x-local-test-owner": "phase2-owner",
  "x-local-test-owner-email": "owner@example.test",
};

test("owner URL requests are reviewed, rejected or approved with the former URL retained", {
  tag: "@story:MIG-16 @domain:url-management @risk:high @env:local @mutation:write",
}, async ({ page }) => {
  await proxyLocalWorker(page, ownerIdentity);
  const suffix = `${Date.now()}`;
  const rejectedSlug = `e2e-rejected-${suffix}`;
  const approvedSlug = `e2e-approved-${suffix}`;
  const ownerRequestsUrl = "http://127.0.0.1:4194/owner/businesses/biz-test-001/pages/page-test-001/requests";

  await page.goto(ownerRequestsUrl);
  const ownerRequests = page.getByTestId("owner-main");
  await expect(ownerRequests).toHaveAttribute("data-page", "owner-requests");
  await page.getByLabel("New link name").fill(rejectedSlug);
  await page.getByLabel("Reason").fill("The first URL request is a rejection-path acceptance check.");
  await page.getByRole("button", { name: "Send request" }).click();
  await expect(ownerRequests).toContainText("Request sent.");
  await expect(ownerRequests).toContainText(rejectedSlug);
  await expect(ownerRequests).toContainText("Waiting for NexTap");

  await page.getByLabel("New link name").fill(approvedSlug);
  await page.getByLabel("Reason").fill("The second URL request is an approval-path acceptance check.");
  await page.getByRole("button", { name: "Send request" }).click();
  await expect(ownerRequests).toContainText(approvedSlug);

  await page.unrouteAll({ behavior: "wait" });
  await proxyLocalWorker(page, { "x-local-test-staff": "test-admin" });
  await page.goto("http://127.0.0.1:4193/business/biz-test-001/slug-review");
  const rejectedRequest = page.locator("li").filter({ hasText: rejectedSlug });
  await expect(rejectedRequest).toBeVisible();
  await rejectedRequest.getByRole("button", { name: "Reject", exact: true }).click();
  await page.getByLabel("Your reason").fill("Rejected during browser acceptance.");
  await page.getByRole("button", { name: "Reject the address" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Request rejected." })).toHaveCount(1);

  const approvedRequest = page.locator("li").filter({ hasText: approvedSlug });
  await expect(approvedRequest).toBeVisible();
  await approvedRequest.getByRole("button", { name: "Approve", exact: true }).click();
  await page.getByLabel("Your reason").fill("Approved during browser acceptance.");
  await page.getByRole("button", { name: "Approve the address" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Request approved." })).toHaveCount(1);

  await page.unrouteAll({ behavior: "wait" });
  await proxyLocalWorker(page, ownerIdentity);
  await page.goto(ownerRequestsUrl);
  await expect(ownerRequests).toContainText(rejectedSlug);
  await expect(ownerRequests).toContainText(approvedSlug);
  const rejectedStatus = ownerRequests.getByText(rejectedSlug, { exact: true }).locator("xpath=../..");
  const approvedStatus = ownerRequests.getByText(approvedSlug, { exact: true }).locator("xpath=../..");
  await expect(rejectedStatus).toContainText("Not approved");
  await expect(rejectedStatus).toContainText("Rejected during browser acceptance.");
  await expect(approvedStatus).toContainText("Approved");
  await expect(approvedStatus).toContainText("Approved during browser acceptance.");

  const formerUrl = await page.request.get(`${workerOrigin}/local/live/b/synthetic-profile`);
  const renamedUrl = await page.request.get(`${workerOrigin}/local/live/b/${approvedSlug}`);
  expect(formerUrl.status()).toBe(200);
  expect(renamedUrl.status()).toBe(200);
  const formerProfile = await formerUrl.text();
  const renamedProfile = await renamedUrl.text();
  expect(formerProfile).toContain("Synthetic Profile");
  expect(renamedProfile).toContain("Synthetic Profile");
  expect(formerProfile).toBe(renamedProfile);
  await page.unrouteAll({ behavior: "wait" });
});

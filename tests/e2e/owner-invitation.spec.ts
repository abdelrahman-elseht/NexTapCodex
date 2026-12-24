import { expect, test } from "@playwright/test";

const appOrigin = "http://127.0.0.1:4194";
const invitationToken = "synthetic-invitation-token-for-browser-test";

test("invitation waits for an explicit redemption attempt and a missing Access session cannot look successful", {
  tag: "@story:AUTH-01 @domain:owner-invitation @risk:high @env:local @mutation:read",
}, async ({ page }) => {
  let redemptionRequests = 0;
  let submittedToken: unknown;
  await page.route("**/owner/invitations/redeem", async (route) => {
    redemptionRequests += 1;
    submittedToken = route.request().postDataJSON()?.token;
    await route.fulfill({ status: 401, contentType: "application/json", body: JSON.stringify({ error: "unauthorized" }) });
  });

  await page.goto(`${appOrigin}/owner/invitations/${invitationToken}`);
  const redeem = page.getByRole("button", { name: "Redeem invitation" });
  await expect(redeem).toBeVisible();
  await expect(page.getByText(/we will email a sign-in code to the address that received this invitation/i)).toBeVisible();
  expect(redemptionRequests).toBe(0);

  await redeem.click();
  await expect.poll(() => redemptionRequests).toBe(1);
  expect(submittedToken).toBe(invitationToken);
  // No session: the owner is asked to sign in by emailed code, still on the invitation's address so they can redeem after.
  await expect(page.getByTestId("owner-sign-in")).toBeVisible();
  await expect(page.getByRole("button", { name: "Email me a code" })).toBeVisible();
  await expect(page).toHaveURL(`${appOrigin}/owner/invitations/${invitationToken}`);
  await expect(page.getByRole("button", { name: "Open workspace" })).toHaveCount(0);
  await expect(page.getByTestId("owner-discovery")).toHaveCount(0);
});

test("invalid invitation shows a recoverable error and can be retried", {
  tag: "@story:AUTH-01 @domain:owner-invitation @risk:high @env:local @mutation:read",
}, async ({ page }) => {
  await page.goto(`${appOrigin}/`);
  await page.goto(`${appOrigin}/owner/invitations/${invitationToken}`);
  let submittedToken: unknown;
  let redemptionRequests = 0;
  await page.route("**/owner/invitations/redeem", async (route) => {
    redemptionRequests += 1;
    submittedToken = route.request().postDataJSON()?.token;
    await route.fulfill({ status: 403, contentType: "application/json", body: JSON.stringify({ error: "invitation_invalid" }) });
  });

  await page.getByRole("button", { name: "Redeem invitation" }).click();
  await expect(page.getByText(/This invitation could not be redeemed/i)).toBeVisible();
  expect(submittedToken).toBe(invitationToken);
  await expect(page.getByRole("button", { name: "Redeem invitation" })).toBeEnabled();
  await page.getByRole("button", { name: "Redeem invitation" }).click();
  await expect.poll(() => redemptionRequests).toBe(2);
  await expect(page.getByText(/This invitation could not be redeemed/i)).toBeVisible();
  await expect(page.getByRole("button", { name: "Open workspace" })).toHaveCount(0);
  await expect(page.getByTestId("owner-discovery")).toHaveCount(0);
});

import { expect, test } from "@playwright/test";
import { proxyLocalWorker } from "./local-worker";

const workerOrigin = "http://127.0.0.1:8787";
const identityHeaders = {
  "x-local-test-owner": "phase2-owner",
  "x-local-test-owner-email": "owner@example.test",
  "x-owner-grant-revision": "1",
  "x-owner-service-revision": "1",
  "x-owner-assignment-revision": "1",
  "x-owner-module-revision": "1",
  "x-owner-page-grant-revision": "0",
};

test("owner page editor keeps a stale local draft and reloads the current revision", {
  tag: "@domain:owner-pages @risk:high @env:local @mutation:write",
}, async ({ page }) => {
  await proxyLocalWorker(page, identityHeaders);
  await page.goto("http://127.0.0.1:4194/owner/businesses/biz-test-001/pages/page-test-001/pages");

  const editor = page.getByTestId("owner-main");
  await expect(editor).toHaveAttribute("data-page", "owner-pages");
  // Section navigation exposes the API section kind as its button name; the
  // adjacent visibility control has a separate "Hide/Show about" name.
  await editor.getByRole("button", { name: "about", exact: true }).click();
  const headingField = page.getByLabel("About heading");
  const bodyField = page.getByLabel("Description");
  await expect(headingField).toBeVisible();
  await expect(bodyField).toBeVisible();
  const staleDraft = { heading: "Unsubmitted owner draft", body: "Keep this text after conflict." };
  await headingField.fill(staleDraft.heading);
  await bodyField.fill(staleDraft.body);

  const read = await page.request.get(
    `${workerOrigin}/owner/businesses/biz-test-001/pages/page-test-001/draft`,
    { headers: identityHeaders },
  );
  expect(read.status()).toBe(200);
  const currentDraft = await read.json() as {
    draftRevision: number;
    sections: Array<{ kind: string; content: unknown }>;
  };
  const currentSection = currentDraft.sections.find((section) => section.kind === "about");
  expect(currentSection).toBeDefined();
  const competingContent = { heading: "Saved by another owner", body: "This is the latest server revision." };
  const competingSave = await page.request.put(
    `${workerOrigin}/owner/businesses/biz-test-001/pages/page-test-001/sections/about`,
    {
      headers: { ...identityHeaders, "content-type": "application/json" },
      data: { expectedRevision: currentDraft.draftRevision, content: competingContent },
    },
  );
  expect(competingSave.status()).toBe(200);
  const competingRevision = (await competingSave.json() as { revision: number }).revision;

  const staleSave = page.waitForResponse((response) =>
    new URL(response.url()).pathname.endsWith("/sections/about") && response.request().method() === "PUT",
  );
  await page.getByRole("button", { name: "Save draft" }).click();
  expect((await staleSave).status()).toBe(409);
  await expect(page.getByRole("status")).toContainText("Your current edits are still here");
  await expect(headingField).toHaveValue(staleDraft.heading);
  await expect(bodyField).toHaveValue(staleDraft.body);

  await page.reload();
  await expect(editor).toHaveAttribute("data-page", "owner-pages");
  // A reload resets the editor to the first section (profile-view), which has its own "About heading" field.
  await editor.getByRole("button", { name: "about", exact: true }).click();
  await expect(headingField).toHaveValue(competingContent.heading);
  await expect(bodyField).toHaveValue(competingContent.body);

  const refreshed = await page.request.get(
    `${workerOrigin}/owner/businesses/biz-test-001/pages/page-test-001/draft`,
    { headers: identityHeaders },
  );
  expect(refreshed.status()).toBe(200);
  expect(await refreshed.json()).toMatchObject({ draftRevision: competingRevision });
});

import { expect, test } from "@playwright/test";
import { pickTemplateOnce, proxyLocalWorker } from "./local-worker";
import { routePreview } from "./site-templates-helpers";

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

// The Pages screen is the live editor: the owner taps the About part of their own page, changes it in its window and presses
// Done, which saves the profile-view draft.
test("owner page editor keeps a stale local draft and reloads the current revision", {
  tag: "@domain:owner-pages @risk:high @env:local @mutation:write",
}, async ({ page }) => {
  await pickTemplateOnce(page, identityHeaders);
  await proxyLocalWorker(page, identityHeaders);
  await routePreview(page);
  await page.goto("http://127.0.0.1:4194/owner/businesses/biz-test-001/pages/page-test-001/pages?view=edit");

  const editor = page.getByTestId("owner-main");
  await expect(editor).toHaveAttribute("data-page", "owner-pages");
  const preview = page.frameLocator('[data-testid="live-editor-preview"]');
  const aboutWindow = page.getByRole("dialog");
  const headingField = aboutWindow.getByLabel("Heading (optional)");
  const bodyField = aboutWindow.getByLabel("Description");
  const cancel = aboutWindow.getByRole("button", { name: "Cancel", exact: true });
  // Taps before the saved page and the preview's Edit marks are there are dropped.
  async function ready() {
    await expect(page.getByText("Saved privately")).toBeVisible();
    await expect(preview.locator(".nextap-editor-pill").first()).toBeAttached();
  }
  async function openAbout() {
    await preview.locator('[data-edit-section="about"]').click();
    await expect(headingField).toBeVisible();
  }
  async function expectAbout(value: { heading: string; body: string }) {
    await openAbout();
    await expect(headingField).toHaveValue(value.heading);
    await expect(bodyField).toHaveValue(value.body);
    await cancel.click();
    await expect(aboutWindow).toBeHidden();
  }
  await ready();
  await openAbout();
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
    sections: Array<{ kind: string; content: Record<string, unknown> }>;
  };
  const currentSection = currentDraft.sections.find((section) => section.kind === "profile-view");
  expect(currentSection).toBeDefined();
  const competingContent = { heading: "Saved by another owner", body: "This is the latest server revision." };
  const competingSave = await page.request.put(
    `${workerOrigin}/owner/businesses/biz-test-001/pages/page-test-001/sections/profile-view`,
    {
      headers: { ...identityHeaders, "content-type": "application/json" },
      data: { expectedRevision: currentDraft.draftRevision, content: { ...currentSection!.content, about: competingContent } },
    },
  );
  expect(competingSave.status()).toBe(200);
  const competingRevision = (await competingSave.json() as { revision: number }).revision;

  const staleSave = page.waitForResponse((response) =>
    new URL(response.url()).pathname.endsWith("/sections/profile-view") && response.request().method() === "PUT",
  );
  await aboutWindow.getByRole("button", { name: "Done", exact: true }).click();
  expect((await staleSave).status()).toBe(409);
  await expect(editor.getByRole("status").filter({ hasText: "changed on another phone or tab" })).toContainText("Your last change isn't saved yet.");
  // The window stays open with the typed text and asks which version stays.
  await expect(headingField).toHaveValue(staleDraft.heading);
  await expect(bodyField).toHaveValue(staleDraft.body);
  await expect(aboutWindow.getByRole("button", { name: "Keep my change" })).toBeVisible();

  await aboutWindow.getByRole("button", { name: "Use the other version" }).click();
  await expect(aboutWindow).toBeHidden();
  await expectAbout(competingContent);

  await page.reload();
  await expect(editor).toHaveAttribute("data-page", "owner-pages");
  await ready();
  await expectAbout(competingContent);

  const refreshed = await page.request.get(
    `${workerOrigin}/owner/businesses/biz-test-001/pages/page-test-001/draft`,
    { headers: identityHeaders },
  );
  expect(refreshed.status()).toBe(200);
  expect(await refreshed.json()).toMatchObject({ draftRevision: competingRevision });
});

import { expect, test, type Route } from "@playwright/test";
import { pickTemplateOnce, proxyLocalWorker } from "./local-worker";
import { routePreview } from "./site-templates-helpers";

const ownerOrigin = "http://127.0.0.1:4194";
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
test("owner page editor retains edits after an offline save and reloads the persisted revision only on request", {
  tag: "@domain:owner-pages @risk:high @env:local @mutation:write",
}, async ({ page }) => {
  await pickTemplateOnce(page, identityHeaders);
  await proxyLocalWorker(page, identityHeaders);
  await routePreview(page);
  await page.goto(`${ownerOrigin}/owner/businesses/biz-test-001/pages/page-test-001/pages?view=edit`);

  const editor = page.getByTestId("owner-main");
  await expect(editor).toHaveAttribute("data-page", "owner-pages");
  const preview = page.frameLocator('[data-testid="live-editor-preview"]');
  const aboutWindow = page.getByRole("dialog");
  const headingField = aboutWindow.getByLabel("Heading (optional)");
  const bodyField = aboutWindow.getByLabel("Description");
  const done = aboutWindow.getByRole("button", { name: "Done", exact: true });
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
  await ready();

  const read = await page.request.get(
    `${workerOrigin}/owner/businesses/biz-test-001/pages/page-test-001/draft`,
    { headers: identityHeaders },
  );
  expect(read.status()).toBe(200);
  const latest = await read.json() as {
    draftRevision: number;
    sections: Array<{ kind: string; content: { about?: { heading?: string; body?: string } } }>;
  };
  const persisted = latest.sections.find((section) => section.kind === "profile-view")?.content.about;
  expect(persisted?.body).toBeTruthy();

  const localEdits = { heading: "Offline owner edits", body: "Keep these edits until I choose to reload." };
  await openAbout();
  await headingField.fill(localEdits.heading);
  await bodyField.fill(localEdits.body);

  let droppedSaves = 0;
  const dropDraftSave = async (route: Route) => {
    if (route.request().method() === "PUT") {
      droppedSaves += 1;
      await route.abort("failed");
      return;
    }
    await route.fallback();
  };
  await page.route("**/owner/businesses/biz-test-001/pages/page-test-001/sections/profile-view", dropDraftSave);
  await done.click();

  await expect(editor.getByRole("status").filter({ hasText: "Couldn't reach NexTap" })).toBeVisible();
  await expect(editor.getByText("Not saved yet", { exact: true })).toBeVisible();
  expect(droppedSaves).toBe(1);
  // The window stays open with the typed text and says why.
  await expect(aboutWindow.getByRole("alert")).toContainText("Couldn't reach NexTap");
  await expect(headingField).toHaveValue(localEdits.heading);
  await cancel.click();
  await expect(aboutWindow).toBeHidden();
  // Closed, the edit is still there, and can be sent again.
  await openAbout();
  await expect(headingField).toHaveValue(localEdits.heading);
  await expect(bodyField).toHaveValue(localEdits.body);
  await expect(done).toBeEnabled();
  await cancel.click();

  await page.unroute("**/owner/businesses/biz-test-001/pages/page-test-001/sections/profile-view", dropDraftSave);
  await page.reload();
  await expect(editor).toHaveAttribute("data-page", "owner-pages");
  await ready();
  await openAbout();
  await expect(headingField).toHaveValue(persisted!.heading ?? "");
  await expect(bodyField).toHaveValue(persisted!.body ?? "");

  const refreshed = await page.request.get(
    `${workerOrigin}/owner/businesses/biz-test-001/pages/page-test-001/draft`,
    { headers: identityHeaders },
  );
  expect(refreshed.status()).toBe(200);
  const recovered = await refreshed.json() as typeof latest;
  expect(recovered).toMatchObject({ draftRevision: latest.draftRevision });
  expect(recovered.sections.find((section) => section.kind === "profile-view")?.content.about).toEqual(persisted);
});

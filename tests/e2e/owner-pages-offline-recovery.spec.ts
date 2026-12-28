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

// The Pages screen is the live editor: the owner taps the About part of their own page, changes it on the About screen and
// presses Done, which saves the profile-view draft.
test("owner page editor retains edits after an offline save and sends them after a reload", {
  tag: "@domain:owner-pages @risk:high @env:local @mutation:write",
}, async ({ page }) => {
  await pickTemplateOnce(page, identityHeaders);
  await proxyLocalWorker(page, identityHeaders);
  await routePreview(page);
  await page.goto(`${ownerOrigin}/owner/businesses/biz-test-001/pages/page-test-001/pages?view=edit`);

  const editor = page.getByTestId("owner-main");
  await expect(editor).toHaveAttribute("data-page", "owner-pages");
  const preview = page.frameLocator('[data-testid="live-editor-preview"]');
  const about = page.getByTestId("page-about");
  const headingField = about.getByLabel("Title");
  const bodyField = about.getByLabel("Your words");
  const done = about.getByRole("button", { name: "Done", exact: true });
  const back = about.getByRole("button", { name: "Back", exact: true });
  // Taps before the saved page and the preview's Edit marks are there are dropped.
  async function ready() {
    await expect(page.getByText("Loading your page")).toHaveCount(0);
    await expect(preview.locator(".nextap-editor-toolbar")).toBeAttached();
  }
  async function openAbout() {
    // A part of Home is picked first; Change in the bar at the bottom opens its window.
    if (await preview.locator(".nextap-editor-change").isHidden()) await preview.locator('[data-edit-section="about"] h2').click();
    await preview.locator(".nextap-editor-change").click();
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
  await openAbout();
  await headingField.fill(localEdits.heading);
  await bodyField.fill(localEdits.body);
  await done.click();

  await expect(about.getByRole("status").filter({ hasText: "Couldn't reach NexTap" })).toBeVisible();
  expect(droppedSaves).toBeGreaterThan(0);
  // The screen stays with the typed text and says why.
  await expect(headingField).toHaveValue(localEdits.heading);
  await back.click();
  await expect(about).toBeHidden();
  // Left, the edit is still there.
  await openAbout();
  await expect(headingField).toHaveValue(localEdits.heading);
  await expect(bodyField).toHaveValue(localEdits.body);
  await back.click();

  await page.unroute("**/owner/businesses/biz-test-001/pages/page-test-001/sections/profile-view", dropDraftSave);
  await page.reload();
  await expect(editor).toHaveAttribute("data-page", "owner-pages");
  await ready();
  const draft = async () => {
    const reply = await page.request.get(`${workerOrigin}/owner/businesses/biz-test-001/pages/page-test-001/draft`, { headers: identityHeaders });
    expect(reply.status()).toBe(200);
    return await reply.json() as typeof latest;
  };
  const savedAbout = async () => (await draft()).sections.find((section) => section.kind === "profile-view")?.content.about;
  // The words were kept on the phone: the reload sends them, once.
  await expect.poll(async () => (await savedAbout())?.body).toBe(localEdits.body);
  expect((await draft()).draftRevision).toBe(latest.draftRevision + 1);
  await openAbout();
  await expect(headingField).toHaveValue(localEdits.heading);
  await expect(bodyField).toHaveValue(localEdits.body);

  // The shared test page is left as it was found.
  const after = await draft();
  const content = after.sections.find((section) => section.kind === "profile-view")!.content;
  const restored = await page.request.put(`${workerOrigin}/owner/businesses/biz-test-001/pages/page-test-001/sections/profile-view`, {
    headers: identityHeaders, data: { expectedRevision: after.draftRevision, content: { ...content, about: persisted } },
  });
  expect(restored.status()).toBe(200);
});

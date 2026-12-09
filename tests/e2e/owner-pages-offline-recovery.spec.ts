import { expect, test, type Route } from "@playwright/test";
import { proxyLocalWorker } from "./local-worker";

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

test("owner page editor retains edits after an offline save and reloads the persisted revision only on request", {
  tag: "@domain:owner-pages @risk:high @env:local @mutation:write",
}, async ({ page }) => {
  await proxyLocalWorker(page, identityHeaders);
  await page.goto(`${ownerOrigin}/owner/businesses/biz-test-001/pages/page-test-001/pages`);

  const editor = page.getByTestId("owner-main");
  await expect(editor).toHaveAttribute("data-page", "owner-pages");
  await editor.getByRole("button", { name: "about", exact: true }).click();
  const headingField = page.getByLabel("About heading");
  const bodyField = page.getByLabel("Description");
  await expect(headingField).toBeVisible();

  const read = await page.request.get(
    `${workerOrigin}/owner/businesses/biz-test-001/pages/page-test-001/draft`,
    { headers: identityHeaders },
  );
  expect(read.status()).toBe(200);
  const latest = await read.json() as {
    draftRevision: number;
    sections: Array<{ kind: string; content: { heading?: string; body?: string } }>;
  };
  const persisted = latest.sections.find((section) => section.kind === "about");
  expect(persisted).toBeDefined();

  const localEdits = { heading: "Offline owner edits", body: "Keep these edits until I choose to reload." };
  await headingField.fill(localEdits.heading);
  await bodyField.fill(localEdits.body);

  const dropDraftSave = async (route: Route) => {
    const request = route.request();
    if (request.method() === "PUT" && new URL(request.url()).pathname.endsWith("/sections/about")) {
      await route.abort("failed");
      return;
    }
    await route.continue();
  };
  await page.route("**/owner/businesses/biz-test-001/pages/page-test-001/sections/about", dropDraftSave);
  await page.getByRole("button", { name: "Save draft" }).click();

  const status = page.getByRole("status");
  await expect(status).toBeVisible();
  await expect(headingField).toHaveValue(localEdits.heading);
  await expect(bodyField).toHaveValue(localEdits.body);
  await expect(page.getByRole("button", { name: "Save draft" })).toBeEnabled();

  await page.unroute("**/owner/businesses/biz-test-001/pages/page-test-001/sections/about", dropDraftSave);
  await page.reload();
  await expect(editor).toHaveAttribute("data-page", "owner-pages");
  await editor.getByRole("button", { name: "about", exact: true }).click();
  await expect(headingField).toHaveValue(persisted!.content.heading ?? "");
  await expect(bodyField).toHaveValue(persisted!.content.body ?? "");

  const refreshed = await page.request.get(
    `${workerOrigin}/owner/businesses/biz-test-001/pages/page-test-001/draft`,
    { headers: identityHeaders },
  );
  expect(refreshed.status()).toBe(200);
  const recovered = await refreshed.json() as typeof latest;
  expect(recovered).toMatchObject({ draftRevision: latest.draftRevision });
  expect(recovered.sections.find((section) => section.kind === "about")?.content).toEqual(persisted!.content);
});

import { expect, test } from "@playwright/test";
import { proxyLocalWorker } from "./local-worker";

const ownerOrigin = "http://127.0.0.1:4194";
const workerOrigin = "http://127.0.0.1:8787";
const identityHeaders = {
  "x-local-test-owner": "phase2-owner",
  "x-local-test-owner-email": "owner@example.test",
};
// Direct owner API calls carry the same revision fences the owner app sends.
const ownerApiHeaders = {
  ...identityHeaders,
  "x-owner-grant-revision": "1",
  "x-owner-service-revision": "1",
  "x-owner-assignment-revision": "1",
  "x-owner-module-revision": "1",
  "x-owner-page-grant-revision": "0",
  "x-owner-page-publish-module-revision": "1",
};
const catalogApi = `${workerOrigin}/owner/businesses/biz-test-001/pages/page-test-001/catalog`;
const publicCatalogUrl = `${workerOrigin}/local/live/b/synthetic-profile/catalog`;
type CatalogSnapshot = { revision: number; categories: Array<{ id: string; title: Record<string, string> }>; products: Array<{ id: string; visible?: boolean }> };
type PublicCatalog = { categories: unknown[]; products: Array<{ id: string }> };

test("owner discovers an assigned page, edits and publishes its catalog, and reloads the saved result", {
  tag: "@story:AUTH-01 @story:ADM-BIZ-01 @story:MIG-15 @domain:owner-journey @risk:high @env:local @mutation:write",
}, async ({ page }, info) => {
  test.slow();
  // Other specs read the published catalog, so capture it and restore it after the journey.
  // The draft can hold unpublished products from earlier specs (owner-catalog adds one), so the
  // restore keeps only draft products that were published or hidden, then checks the public result.
  const original = await page.request.get(catalogApi, { headers: ownerApiHeaders });
  expect(original.status()).toBe(200);
  const seededCatalog = await original.json() as CatalogSnapshot;
  const publishedBefore = await page.request.get(publicCatalogUrl);
  expect(publishedBefore.status()).toBe(200);
  const publishedCatalog = await publishedBefore.json() as PublicCatalog;
  const publishedIds = new Set(publishedCatalog.products.map((product) => product.id));
  const restoredProducts = seededCatalog.products.filter((product) => publishedIds.has(product.id) || product.visible === false);
  const categoryName = { en: `Journey drinks ${info.project.name}`, ar: `مشروبات الرحلة ${info.project.name}` };
  const productTitle = { en: `Journey mint tea ${info.project.name}`, ar: "شاي النعناع" };
  try {
    // Invitation redemption follows an existing Access session; this local journey never sends or claims an OTP.
    await page.goto(`${ownerOrigin}/owner/invitations/synthetic-journey-invitation`);
    await expect(page.getByText(/sign in through your business’s Cloudflare Access owner link/i)).toBeVisible();
    await expect(page.getByRole("button", { name: /one-time code|send code|send otp/i })).toHaveCount(0);
    await expect(page.locator("body")).not.toContainText(/one-time code|OTP|code was sent/i);

    await proxyLocalWorker(page, identityHeaders);
    await page.goto(`${ownerOrigin}/`);
    const discovery = page.getByTestId("owner-discovery");
    await expect(discovery).toBeVisible();
    await expect(page.getByRole("button", { name: "Choose business" })).toBeVisible();
    await page.getByRole("button", { name: "Choose business" }).click();
    await page.getByRole("menuitem", { name: /Synthetic Local Business/ }).click();
    await page.getByRole("button", { name: "Choose page" }).click();
    await page.getByRole("menuitem", { name: /Synthetic Profile/ }).click();
    await page.getByRole("button", { name: "Open workspace" }).click();
    await expect(page).toHaveURL(/\/owner\/businesses\/biz-test-001\/pages\/page-test-001\/overview$/);
    await expect(page.getByTestId("owner-main")).toHaveAttribute("data-page", "owner-overview", { timeout: 20_000 });

    await page.getByRole("button", { name: "Open quick actions" }).click();
    await page.getByRole("menuitem", { name: "Manage catalog" }).click();
    const catalogPage = page.getByTestId("owner-main");
    await expect(catalogPage).toHaveAttribute("data-page", "owner-catalog");
    // The seeded catalog already contains `synthetic-item`; exercise its supported
    // category and bilingual-title editors instead of depending on the add form.
    const categories = catalogPage.getByRole("region", { name: "Categories", exact: true });
    await expect(categories).toBeVisible({ timeout: 20_000 });
    // The add-category form is rendered after the existing category rows, so target its inputs (last match).
    await categories.getByLabel("English category name").last().fill(categoryName.en);
    await categories.getByLabel("Arabic category name").last().fill(categoryName.ar);
    await categories.getByRole("button", { name: /^(Add category|إضافة فئة)$/ }).click();
    // Each product is a collapsed disclosure group named by its product code.
    const product = catalogPage.getByRole("group", { name: "synthetic-item", exact: true });
    await product.locator("summary").click();
    await product.getByLabel("English title").fill(productTitle.en);
    await product.getByLabel("Arabic title").fill(productTitle.ar);
    await product.getByRole("combobox", { name: "Category" }).click();
    await page.getByRole("option", { name: categoryName.en, exact: true }).click();

    const saveResponse = page.waitForResponse((response) =>
      new URL(response.url()).pathname.endsWith("/catalog") && response.request().method() === "PUT",
    );
    await product.getByRole("button", { name: "Save changes" }).click();
    expect((await saveResponse).ok()).toBeTruthy();
    await expect(product.locator('[data-help="catalog.product.save"]')).toHaveAttribute("data-help-state", "saved");

    const publishResponse = page.waitForResponse((response) =>
      new URL(response.url()).pathname.endsWith("/catalog/publish") && response.request().method() === "POST",
    );
    await page.getByRole("button", { name: "Publish products" }).click();
    expect((await publishResponse).ok()).toBeTruthy();
    await expect(page.getByRole("status").filter({ hasText: "Products sent for publishing." })).toBeVisible();

    const publicCatalog = await page.request.get(publicCatalogUrl);
    expect(publicCatalog.ok()).toBeTruthy();
    expect(await publicCatalog.json()).toMatchObject({
      categories: expect.arrayContaining([
        expect.objectContaining({ title: categoryName }),
      ]),
      products: expect.arrayContaining([
        expect.objectContaining({ productCode: "synthetic-item", title: productTitle, priceMinor: 1250 }),
      ]),
    });

    await page.reload();
    await expect(page.getByTestId("owner-main")).toHaveAttribute("data-page", "owner-catalog");
    // The title also appears in the raw-JSON panel, so check the saved product's own summary row.
    await expect(product.locator("summary")).toContainText(productTitle.en, { timeout: 20_000 });

    const deniedPage = await page.request.get(
      `${workerOrigin}/owner/businesses/biz-test-001/pages/page-test-001/draft`,
      { headers: { ...identityHeaders, "x-local-test-owner-email": "other@example.test" } },
    );
    expect(deniedPage.status()).toBe(403);
    await page.unrouteAll({ behavior: "wait" });
  } finally {
    const current = await (await page.request.get(catalogApi, { headers: ownerApiHeaders })).json() as CatalogSnapshot;
    const restored = await page.request.put(catalogApi, { headers: { ...ownerApiHeaders, "content-type": "application/json" },
      data: { expectedRevision: current.revision, categories: seededCatalog.categories.map(({ id, title }) => ({ id, title })), products: restoredProducts } });
    expect(restored.status()).toBe(200);
    const republished = await page.request.post(`${catalogApi}/publish`, { headers: { ...ownerApiHeaders, "content-type": "application/json" },
      data: { expectedRevision: (await restored.json() as { revision: number }).revision } });
    expect(republished.ok()).toBeTruthy();
    const publishedAfter = await (await page.request.get(publicCatalogUrl)).json() as PublicCatalog;
    expect({ categories: publishedAfter.categories, products: publishedAfter.products })
      .toEqual({ categories: publishedCatalog.categories, products: publishedCatalog.products });
  }
});

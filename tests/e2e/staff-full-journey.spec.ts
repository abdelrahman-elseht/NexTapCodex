import { expect, test } from "@playwright/test";
import { proxyLocalWorker } from "./local-worker";

const staffOrigin = "http://127.0.0.1:4193";

test("staff creates a business, previews and publishes its page, searches media, and checks recovery", {
  tag: "@story:ADM-BIZ-01 @domain:staff @risk:high @env:local @mutation:write",
}, async ({ page }) => {
  // This journey chains about twenty local-worker writes and reads across five screens.
  test.slow();
  await proxyLocalWorker(page, { "x-local-test-staff": "test-admin" });

  let businessCreates = 0;
  let pageCreates = 0;
  let invitationAttempts = 0;
  const invitationHeaders: Array<{ key: string | undefined; revision: string | undefined }> = [];
  page.on("request", (request) => {
    const path = new URL(request.url()).pathname;
    if (request.method() === "POST" && path === "/admin/businesses") businessCreates += 1;
    if (request.method() === "POST" && /^\/admin\/businesses\/[^/]+\/pages$/.test(path)) pageCreates += 1;
  });
  await page.route(/\/admin\/businesses\/[^/]+\/owner-invitations$/, async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    invitationAttempts += 1;
    invitationHeaders.push({
      key: route.request().headers()["idempotency-key"],
      revision: route.request().headers()["x-expected-grant-revision"],
    });
    if (invitationAttempts === 1) {
      return route.fulfill({ status: 201, contentType: "application/json", body: JSON.stringify({ invitationId: "journey-invite", grantRevision: 2, expiresAt: "2026-12-12T00:00:00.000Z", deliveryStatus: "failed", deliveryError: "delivery_unavailable" }) });
    }
    return route.fulfill({ status: 201, contentType: "application/json", body: JSON.stringify({ invitationId: "journey-invite", grantRevision: 2, expiresAt: "2026-12-12T00:00:00.000Z", deliveryStatus: "sent" }) });
  });
  // The staff setup form creates an identity-only profile. Supply the smallest valid
  // renderable profile at the supported page-creation boundary so this journey can exercise real
  // publication validation without weakening that contract.
  await page.route("**/admin/businesses/*/pages", async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    const body = route.request().postDataJSON() as Record<string, unknown>;
    const name = String(body.initialProfile && typeof body.initialProfile === "object"
      ? (body.initialProfile as Record<string, unknown>).businessName ?? ""
      : "");
    // Fall back to the local-worker proxy so the rewritten request keeps the staff identity.
    return route.fallback({
      postData: JSON.stringify({
        ...body,
        initialProfile: {
          language: "en", direction: "ltr", brandName: name, businessName: name,
          logo: { src: "logo.svg", alt: name }, cover: { src: "cover.webp", alt: name },
          location: "Cairo", openStatus: "Open", rating: "5.0", contact: { phone: "+201000000001" },
          actions: { directions: "https://example.test/map" },
          services: [{ id: "consultation", title: "Consultation", description: "Introductory consultation", image: { src: "service.webp", alt: "Consultation" } }],
          topPicks: [], testimonials: [], about: { heading: "About", body: name }, gallery: [], socialLinks: [],
          openingHours: [], branches: [], faqs: [], payments: [], footerLogo: { src: "logo.svg", alt: name },
        },
      }),
    });
  });

  await page.goto(staffOrigin);
  await page.getByRole("button", { name: "New business" }).click();
  const businessName = `Journey ${crypto.randomUUID()}`;
  const slug = `journey-${crypto.randomUUID().slice(0, 8)}`;
  await page.getByLabel("Business name").fill(businessName);
  await page.locator("#new-business-type").selectOption({ index: 1 });
  await page.getByLabel("Page name").fill("Main page");
  await page.getByLabel("Page address").fill(slug);
  await page.locator("#new-business summary").click();
  await page.locator("#new-business-timezone").fill("Africa/Cairo");
  await page.getByLabel("Owner email (optional)").fill("journey-owner@example.test");

  const createButton = page.getByRole("button", { name: "Create business and page" });
  await createButton.click();
  // The directory list has its own loading status; scope to the setup form. Setup chains
  // business, page, and invitation writes, so allow the local worker time for all three.
  const setupStatus = page.locator("#new-business").getByRole("status");
  await expect(setupStatus).toContainText("invitation is recorded, but email delivery is unconfirmed", { timeout: 30_000 });
  expect(invitationAttempts).toBe(1);
  await expect(page.getByRole("button", { name: "Retry owner invitation" })).toBeEnabled();
  await expect(page.getByLabel("Business name")).toBeDisabled();
  expect(businessCreates).toBe(1);
  expect(pageCreates).toBe(1);

  await page.getByRole("button", { name: "Retry owner invitation" }).click();
  // Setup completion is exposed by the form's submit control; there is no separate
  // invitation status label in the directory UI.
  await expect(page.getByRole("button", { name: "Setup complete" })).toBeDisabled();
  await expect(page.getByLabel("Owner email (optional)")).toBeDisabled();
  expect(businessCreates).toBe(1);
  expect(pageCreates).toBe(1);
  expect(invitationAttempts).toBe(2);
  expect(invitationHeaders[0]?.key).toBeTruthy();
  expect(invitationHeaders[1]?.key).toBe(invitationHeaders[0]?.key);
  expect(invitationHeaders.map(({ revision }) => revision)).toEqual(["1", "1"]);

  await page.getByLabel("Back to businesses").click();
  const directorySearch = page.locator("#staff-business-search");
  await directorySearch.fill(businessName);
  const businessLink = page.getByRole("link", { name: new RegExp(businessName) });
  await expect(businessLink).toBeVisible();
  const href = await businessLink.getAttribute("href");
  expect(href).toMatch(/^\/business\/biz-[0-9a-f-]+$/i);
  const createdBusinessId = href!.split("/").at(-1)!;
  await businessLink.click();
  await expect(page.getByTestId("staff-business-context")).toHaveAttribute("data-business-id", createdBusinessId);

  // Page IDs are generated in the browser, so read the business's server-confirmed page list.
  const overviewResponse = await page.request.get(`http://127.0.0.1:8787/admin/businesses/${createdBusinessId}/overview`, { headers: { "x-local-test-staff": "test-admin" } });
  expect(overviewResponse.ok()).toBeTruthy();
  const overview = await overviewResponse.json() as { pages: Array<{ pageId: string; title: string }> };
  const mainPage = overview.pages.find((candidate) => candidate.title === "Main page");
  expect(mainPage?.pageId).toMatch(/^page-[0-9a-f-]+$/i);
  const pageId = mainPage!.pageId;

  await page.goto(`${staffOrigin}/business/${createdBusinessId}/profile?pageId=${encodeURIComponent(pageId)}`);
  // The screen names the page by its address, not its ID; the preview link below carries the ID.
  await expect(page.getByRole("definition").filter({ hasText: new RegExp(`^${slug}$`) })).toBeVisible();
  // Base UI's `render` prop outputs an anchor, but its accessible role can vary
  // with the rendered primitive. Identify the preview action by its contract URL.
  const previewLink = page.locator(`a[href="/local/preview/${pageId}"]`);
  await expect(previewLink).toBeVisible();
  // Popups do not inherit page routes; authenticate the preview at context level through the Vite proxy.
  await page.context().route(`${staffOrigin}/local/preview/${pageId}`, (route) => route.fallback({
    headers: { ...route.request().headers(), "x-local-test-staff": "test-admin" },
  }));
  const preview = page.waitForEvent("popup");
  await previewLink.click();
  const previewPage = await preview;
  await expect(previewPage).toHaveURL(new RegExp(`/local/preview/${pageId}$`));
  await expect(previewPage.getByRole("heading", { level: 1, name: businessName })).toBeVisible();
  await expect(previewPage.locator("main.screen")).toContainText("Consultation"); // the catalog and cart layers are <main> too
  await previewPage.close();

  await page.getByRole("button", { name: "Publish saved draft" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Customers see the new version now." })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText("Published version").locator(".." )).not.toContainText("0");

  await page.goto(`${staffOrigin}/business/${createdBusinessId}/media`);
  await page.getByRole("combobox", { name: "Upload target page" }).click();
  await page.getByRole("option", { name: /^Main page · \// }).click();
  await page.getByRole("button", { name: "Set upload page" }).click();
  await expect(page.getByLabel("Search this business's media")).toBeVisible();
  const searchValue = `journey-${crypto.randomUUID()}`;
  const mediaResponse = page.waitForResponse((response) => response.request().method() === "GET" && new URL(response.url()).pathname === `/admin/businesses/${createdBusinessId}/media` && new URL(response.url()).searchParams.get("search") === searchValue);
  await page.getByLabel("Search this business's media").fill(searchValue);
  expect((await mediaResponse).ok()).toBeTruthy();

  const recoveryResponse = page.waitForResponse((response) => response.request().method() === "GET" && new URL(response.url()).pathname === `/admin/businesses/${createdBusinessId}/recovery`);
  await page.goto(`${staffOrigin}/business/${createdBusinessId}/recovery`);
  await expect(page.getByText("No recovery items need attention")).toBeVisible({ timeout: 15_000 });
  expect((await recoveryResponse).ok()).toBeTruthy();
  const refreshResponse = page.waitForResponse((response) => response.request().method() === "GET" && new URL(response.url()).pathname === `/admin/businesses/${createdBusinessId}/recovery`);
  await page.getByRole("button", { name: "Refresh recovery status" }).click();
  expect((await refreshResponse).ok()).toBeTruthy();
});

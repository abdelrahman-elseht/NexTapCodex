/**
 * Design-review screenshot capture for Phase 2 staff, owner, and public screens (@review).
 * Opt-in only: runs when NEXTAP_REVIEW_SCREENSHOTS=1, otherwise every test is skipped.
 * Writes full-page PNGs to .tmp-verify/review/<project>/<area>-<screen>-<state>-<locale>.png.
 * Not an assertion suite: a screen that cannot be reached is logged as "REVIEW-MISS" and skipped.
 * Harness patterns: ./local-worker.ts (proxy), public-offline.spec.ts (saved-copy setup).
 */
import { resolve } from "node:path";
import { expect, test, type Page, type Route, type TestInfo } from "@playwright/test";
import { proxyLocalWorker } from "./local-worker";

const worker = "http://127.0.0.1:8787";
const staffOrigin = "http://127.0.0.1:4193";
const ownerOrigin = "http://127.0.0.1:4194";
const businessId = "biz-test-001";
const pageId = "page-test-001";
const staffIdentity = { "x-local-test-staff": "test-admin" };
const staffJson = { ...staffIdentity, "content-type": "application/json" };
const ownerIdentity = { "x-local-test-owner": "phase2-owner", "x-local-test-owner-email": "owner@example.test" };
const ownerWorkspace = `${ownerOrigin}/owner/businesses/${businessId}/pages/${pageId}`;

async function settle(page: Page) {
  await page.waitForLoadState("networkidle", { timeout: 10_000 }).catch(() => undefined);
  await expect(page.getByText(/^Loading|^جارٍ التحميل/)).toHaveCount(0, { timeout: 15_000 }).catch(() => undefined);
  await page.waitForTimeout(300);
}

async function shot(page: Page, info: TestInfo, name: string) {
  await page.screenshot({ path: resolve(".tmp-verify/review", info.project.name, `${name}.png`), fullPage: true });
}

/** Runs one capture step; a failure is logged and does not stop the remaining screens. */
async function capture(info: TestInfo, label: string, step: () => Promise<void>) {
  try {
    await step();
  } catch (error) {
    console.log(`REVIEW-MISS ${info.project.name} ${label}: ${String(error instanceof Error ? error.message : error).split("\n")[0]}`);
  }
}

async function staffArabic(page: Page) {
  await page.getByRole("button", { name: "Switch language to Arabic" }).click();
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await settle(page);
}

async function ownerArabic(page: Page) {
  await page.getByRole("button", { name: "العربية", exact: true }).first().click();
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await settle(page);
}

/** Captures a screen in English, then switches the in-app locale and captures Arabic. */
async function bilingual(page: Page, info: TestInfo, base: string, toArabic: (page: Page) => Promise<void>, open: () => Promise<void>) {
  await capture(info, base, async () => {
    await open();
    await settle(page);
    await shot(page, info, `${base}-en`);
    await toArabic(page);
    await shot(page, info, `${base}-ar`);
  });
}

test.describe("review screenshots @review", () => {
  test.skip(process.env.NEXTAP_REVIEW_SCREENSHOTS !== "1", "Set NEXTAP_REVIEW_SCREENSHOTS=1 to capture design-review screenshots.");
  test.describe.configure({ timeout: 600_000 });
  // Bounded waits so one unreachable control is logged as a miss instead of consuming the test timeout.
  test.use({ actionTimeout: 15_000, navigationTimeout: 30_000 });

  test("staff screens", { tag: "@review" }, async ({ page, request }, info) => {
    await proxyLocalWorker(page, staffIdentity);
    const business = `${staffOrigin}/business/${businessId}`;
    const screens: Array<[string, string]> = [
      ["directory-default", `${staffOrigin}/`],
      ["overview-default", business],
      ["profile-factory-default", `${business}/profile?pageId=${pageId}`],
      ["palettes-default", `${staffOrigin}/palettes`],
      ["media-default", `${business}/media`],
      ["leads-default", `${business}/leads`],
      ["schedules-default", `${business}/schedules`],
      ["slug-review-default", `${business}/slug-review`],
      ["staff-access-default", `${staffOrigin}/staff-access`],
      ["recovery-default", `${business}/recovery`],
    ];
    for (const [screen, url] of screens) await bilingual(page, info, `staff-${screen}`, staffArabic, () => page.goto(url).then(() => undefined));

    // Branches: archive a throwaway branch so "Show archived" has a row; it stays archived (hidden by default).
    let archivedPageId: string | undefined;
    await capture(info, "staff-branches setup", async () => {
      const suffix = `${info.project.name}-${crypto.randomUUID().slice(0, 6)}`.toLowerCase();
      const created = await request.post(`${worker}/admin/businesses/${businessId}/branches`, {
        headers: staffJson,
        data: { parentPageId: pageId, title: `Review archived ${suffix}`, slug: `review-archived-${suffix}`, language: "en", templateId: "profile-default", initialProfile: {} },
      });
      expect(created.status()).toBe(201);
      archivedPageId = (await created.json() as { pageId: string }).pageId;
      const current = await (await request.get(`${worker}/admin/businesses/${businessId}/pages/${archivedPageId}`, { headers: staffJson })).json() as { revision: number };
      const archived = await request.post(`${worker}/admin/businesses/${businessId}/pages/${archivedPageId}/archive`, {
        headers: staffJson, data: { expectedRevision: current.revision, reason: "Design review archived row" },
      });
      expect(archived.ok()).toBeTruthy();
    });
    await bilingual(page, info, "staff-branches-default", staffArabic, () => page.goto(`${business}/branches`).then(() => undefined));
    await bilingual(page, info, "staff-branches-archived", staffArabic, async () => {
      await page.goto(`${business}/branches`);
      await page.getByLabel("Show archived").check();
    });

    // Cards: no cards are seeded locally, so serve one assigned active card and one spare for the replace dialog.
    const now = new Date().toISOString();
    const cards = [
      { cardId: "card-review-1", serial: "NT-000101", state: "active", assignedPageId: pageId, assignedPageTitle: "Synthetic Profile", revision: 3, batchId: "batch-review", batchCode: "B-REVIEW", createdAt: now },
      { cardId: "card-review-2", serial: "NT-000102", state: "inactive", assignedPageId: null, assignedPageTitle: null, revision: 1, batchId: "batch-review", batchCode: "B-REVIEW", createdAt: now },
    ];
    await page.route(/\/admin\/businesses\/[^/]+\/cards\?/, (route) => route.request().method() === "GET"
      ? route.fulfill({ contentType: "application/json", body: JSON.stringify({ cards, nextAfter: null }) })
      : route.fallback());
    await bilingual(page, info, "staff-cards-default", staffArabic, () => page.goto(`${business}/cards`).then(() => undefined));
    // Open the dialog fresh per locale; toggling the language behind a modal dialog is not reliable.
    for (const [locale, toArabic, replaceLabel] of [["en", false, "Replace card"], ["ar", true, "استبدال البطاقة"]] as const) {
      await capture(info, `staff-cards-replace-dialog-${locale}`, async () => {
        await page.goto(`${business}/cards`);
        await settle(page);
        if (toArabic) await staffArabic(page);
        // Keyboard activation: a pointer click on this button timed out in desktop RTL during capture.
        const replace = page.getByRole("button", { name: replaceLabel }).first();
        await replace.focus();
        await page.keyboard.press("Enter");
        await expect(page.getByRole("alertdialog")).toBeVisible();
        await shot(page, info, `staff-cards-replace-dialog-${locale}`);
      });
    }
    await page.unrouteAll({ behavior: "wait" });
    void archivedPageId;
  });

  test("owner screens", { tag: "@review" }, async ({ page }, info) => {
    await bilingual(page, info, "owner-access-landing", ownerArabic, () => page.goto(`${ownerOrigin}/`).then(() => undefined));

    await proxyLocalWorker(page, ownerIdentity);
    await capture(info, "owner-access-empty", async () => {
      await page.route("**/owner/discovery", (route) => route.fulfill({ contentType: "application/json", body: JSON.stringify({ businesses: [] }) }));
      await page.goto(`${ownerOrigin}/`);
      await settle(page);
      await shot(page, info, "owner-access-empty-en");
      await ownerArabic(page);
      await shot(page, info, "owner-access-empty-ar");
      await page.unroute("**/owner/discovery");
    });

    const screens: Array<[string, string, string]> = [
      ["overview", "overview", "owner-overview"],
      ["pages-editor", "pages", "owner-pages"],
      ["media", "media", "owner-media"],
      ["leads", "leads", "owner-leads"],
      ["analytics", "analytics", "owner-analytics"],
      ["schedules", "schedules", "owner-schedules"],
      ["wifi", "wifi", "owner-wifi"],
      ["collaborators", "collaborators", "owner-collaborators"],
      ["url-requests", "requests", "owner-requests"],
      ["plan-usage", "usage", "owner-usage"],
    ];
    for (const [screen, path, dataPage] of screens) {
      await bilingual(page, info, `owner-${screen}-default`, ownerArabic, async () => {
        await page.goto(`${ownerWorkspace}/${path}`);
        await expect(page.getByTestId("owner-main")).toHaveAttribute("data-page", dataPage, { timeout: 20_000 });
      });
    }
    await bilingual(page, info, "owner-catalog-product-expanded", ownerArabic, async () => {
      await page.goto(`${ownerWorkspace}/catalog`);
      const main = page.getByTestId("owner-main");
      await expect(main).toHaveAttribute("data-page", "owner-catalog", { timeout: 20_000 });
      await main.locator('[data-testid^="row-"] [data-help="catalog.product.open"]').first().click();
      await expect(main.locator('[data-testid^="product-"]').first()).toBeVisible();
    });
    await page.unrouteAll({ behavior: "wait" });
  });

  test("public profile", { tag: "@review" }, async ({ page, request }, info) => {
    await capture(info, "public-profile", async () => {
      await page.goto(`${worker}/local/live/b/synthetic-profile`);
      await settle(page);
      await shot(page, info, "public-profile-top-en");
      await page.locator('.tab[data-index="1"]').click();
      const product = page.locator(".product").first();
      await expect(product).toBeVisible();
      await settle(page);
      await shot(page, info, "public-catalog-default-en");
      await product.click();
      const dialog = page.locator("#item-sheet");
      await expect(dialog).toBeVisible();
      await shot(page, info, "public-product-dialog-open-en");
      await dialog.locator("#add-cart").click();
      await dialog.locator("#sheet-close").click();
      await page.locator('.tab[data-index="2"]').click();
      await expect(page.locator("#cart-items .cart-item").first()).toBeVisible();
      await shot(page, info, "public-cart-with-item-en");
    });

    // Salon preset: assign, capture the preview cart, then restore the original preset.
    await capture(info, "public-salon-preset", async () => {
      const before = await (await request.get(`${worker}/admin/businesses/${businessId}/pages/${pageId}`, { headers: staffJson })).json() as { businessTypePresetId?: string; draftRevision: number };
      try {
        const saved = await request.put(`${worker}/admin/businesses/${businessId}/pages/${pageId}/business-type-preset`, { headers: staffJson, data: { presetId: "salon", expectedRevision: before.draftRevision } });
        expect(saved.status()).toBe(200);
        await page.setExtraHTTPHeaders(staffIdentity);
        await page.goto(`${worker}/local/preview/${pageId}`);
        await page.locator('.tab[data-index="2"]').click();
        await expect(page.locator("#cart-receive")).toBeVisible();
        await settle(page);
        await shot(page, info, "public-salon-booking-inquiry-en");
      } finally {
        await page.setExtraHTTPHeaders({});
        const current = await (await request.get(`${worker}/admin/businesses/${businessId}/pages/${pageId}`, { headers: staffJson })).json() as { draftRevision: number };
        const restored = await request.put(`${worker}/admin/businesses/${businessId}/pages/${pageId}/business-type-preset`, { headers: staffJson, data: { presetId: before.businessTypePresetId ?? "general", expectedRevision: current.draftRevision } });
        expect(restored.status()).toBe(200);
      }
    });
    await page.unrouteAll({ behavior: "wait" });
  });

  test("states", { tag: "@review" }, async ({ page }, info) => {
    await proxyLocalWorker(page, ownerIdentity);
    const leadsApi = (handler: (route: Route) => Promise<void>) => page.route(
      (url) => /\/leads$/.test(url.pathname),
      (route) => route.request().resourceType() === "document" ? route.fallback() : handler(route),
    );
    const openLeads = () => page.goto(`${ownerWorkspace}/leads`);

    await capture(info, "state-loading", async () => {
      let release = () => {};
      const held = new Promise<void>((done) => { release = done; });
      await leadsApi(async (route) => { await held; await route.fallback(); });
      await openLeads();
      await expect(page.getByTestId("owner-main")).toHaveAttribute("data-page", "owner-leads", { timeout: 20_000 });
      await page.waitForTimeout(800);
      await shot(page, info, "state-owner-leads-loading-en");
      release();
      await page.unrouteAll({ behavior: "wait" });
    });

    for (const [status, state] of [[500, "error"], [403, "denied"]] as const) {
      await capture(info, `state-${state}`, async () => {
        await proxyLocalWorker(page, ownerIdentity);
        await leadsApi((route) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify({ error: state === "error" ? "internal_error" : "forbidden" }) }));
        await openLeads();
        await settle(page);
        await shot(page, info, `state-owner-leads-${state}-en`);
        await page.unrouteAll({ behavior: "wait" });
      });
    }

    await capture(info, "state-empty", async () => {
      await proxyLocalWorker(page, staffIdentity);
      await page.route(/\/admin\/businesses\/[^/]+\/cards\?/, (route) => route.fulfill({ contentType: "application/json", body: JSON.stringify({ cards: [], nextAfter: null }) }));
      await page.goto(`${staffOrigin}/business/${businessId}/cards`);
      await settle(page);
      await shot(page, info, "state-staff-cards-empty-en");
      await page.unrouteAll({ behavior: "wait" });
    });
  });


});

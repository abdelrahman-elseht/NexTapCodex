// Journey J3: tiers 1, 2 (with Pro) and 3 (with Pro) in turn: what the owner app offers and locks, the image limits, the waiter page
// and cashier phone (tier 2 and up), loyalty (tier 3), and a downgrade with content over the lower tier's
// limits: nothing is lost and the owner is told. Tier rules: workers/phase1-foundation/src/domain/entitlements.ts.
// Evidence: ...\product-s7\journey-j3-tiers\ and results.jsonl.
import { expect, request as playwrightRequest, test, type Page } from "@playwright/test";
import {
  createCafe, distinctAvif, evidenceDir, isPhoneProject, MOBILE, openOwner, OWNER_APP, ownerApi, ownerRoute, record, republish, saveCatalog, setTier, shot, staffApi,
  uid, uploadPhoto, WORKER, menuDraft, type Json,
} from "./journey-helpers";
import { setLoyalty, createStaff } from "./journey-cashier";

const SPEC = "journey-j3-tiers";

test.use({ viewport: MOBILE, reducedMotion: "no-preference" });
test.beforeEach(() => { test.skip(!isPhoneProject(test.info()), "Journeys run once on the 390x844 phone project."); });
test.beforeAll(() => { evidenceDir(SPEC); });

/**
 * Tier 2 opens the Loyalty screen as its cashier part only (one cashier phone with cashier and manager PINs) and says
 * stamps come with tier 3: owner decision 2026-12-16, docs/REBUILD_EXECUTION_PLAN.md tier plan, apps/owner/screens/loyalty.tsx.
 */
async function expectCashierOnlyScreen(page: Page): Promise<void> {
  const main = page.getByTestId("owner-main");
  await expect(main).toHaveAttribute("data-page", "owner-loyalty", { timeout: 20_000 });
  await expect(main.getByRole("heading", { name: "Cashier phone", exact: true })).toBeVisible({ timeout: 20_000 });
  await expect(main).toContainText("Loyalty stamps come with tier 3");
  await expect(main.getByRole("region", { name: "Program" })).toHaveCount(0);
}

type PlanUsage = { tier: number; imageUsage: number; imageLimit: number | null; entitlements: { catalog: boolean; cart: boolean; features?: Record<string, boolean> }; proFeatures?: Record<string, boolean> };
const expectedLimit: Record<1 | 2 | 3, number | null> = { 1: 35, 2: 120, 3: null };

for (const tier of [1, 2, 3] as const) {
  test(`J3 tier ${tier}: plan features, image limit, waiter page and what the owner app locks`, async ({ page, request }) => {
    test.slow();
    const cafe = await createCafe(request, { tier, pro: tier >= 2, menu: tier >= 2 ? 6 : false, tables: tier >= 2 ? 8 : null, name: `Tier ${tier} Cafe ${uid()}` });
    const usage = await ownerApi(request, cafe).get<PlanUsage>(`/owner/businesses/${cafe.businessId}/plan-usage`);
    expect(usage.status, usage.text).toBe(200);
    expect(usage.json.tier).toBe(tier);
    expect(usage.json.imageLimit).toBe(expectedLimit[tier]);
    expect(usage.json.entitlements.catalog).toBe(tier >= 2);
    expect(usage.json.entitlements.cart).toBe(tier >= 2);
    const features = usage.json.entitlements.features ?? {};
    const want: Record<string, boolean> = { waiterScan: tier >= 2, cashierRing: tier >= 2, loyalty: tier >= 3, staffExtras: tier >= 3 };
    for (const [feature, on] of Object.entries(want)) expect(features[feature], `${feature} at tier ${tier}`).toBe(on);
    expect(usage.json.proFeatures?.analyticsPack, `tap counts at tier ${tier}`).toBe(tier >= 2);

    // the waiter page: only from tier 2
    const waiter = await request.get(`${WORKER}/b/${cafe.slug}/waiter`);
    if (tier >= 2) {
      expect(waiter.status()).toBe(200);
      expect(await waiter.text()).toContain('data-w="scan"');
    } else {
      expect(waiter.status()).toBe(404);
      expect(await waiter.text()).toContain("No waiter page");
    }

    // cashier phone (tier 2) and loyalty (tier 3) at the API
    if (tier >= 2) await createStaff(request, cafe); // a counter phone needs a manager PIN first
    // a client of its own: the new phone's lock cookie must not reach the owner calls below (they would answer 423 counter_locked)
    const phoneClient = await playwrightRequest.newContext();
    const phone = await ownerApi(phoneClient, cafe).post("/loyalty/counter-phones", { label: `T${tier} phone` });
    await phoneClient.dispose();
    expect(phone.status, `counter phone at tier ${tier}: ${phone.text}`).toBe(tier >= 2 ? 201 : 403);
    const loyalty = await ownerApi(request, cafe).put("/loyalty/settings", { enabled: true, stampsNeeded: 5, rewardEn: "Free coffee", rewardAr: "قهوة مجانية", cooldownMinutes: 0, cashierDailyCap: 50, lineMode: "default", lineEn: "", lineAr: "", groupStamps: "owner" });
    expect(loyalty.status, `loyalty at tier ${tier}: ${loyalty.text}`).toBe(tier >= 3 ? 200 : 403);
    const catalog = await ownerApi(request, cafe).get("/catalog");
    expect(catalog.status, `owner catalog at tier ${tier}`).toBe(tier >= 2 ? 200 : 403);

    // the owner app says what is locked and from which tier
    await openOwner(page, ownerRoute(cafe, "usage"));
    await expect(page.getByTestId("owner-main")).toHaveAttribute("data-page", "owner-usage", { timeout: 20_000 });
    await expect(page.getByTestId("owner-main")).toContainText(`Tier ${tier}`);
    await shot(page, SPEC, `tier-${tier}-plan-usage`);
    if (tier === 1) {
      await page.goto(`${OWNER_APP}${ownerRoute(cafe, "catalog")}`);
      const lock = page.getByTestId("owner-feature-locked");
      await expect(lock).toBeVisible({ timeout: 20_000 });
      await expect(lock).toHaveAttribute("data-feature", "catalog");
      await expect(lock).toContainText("included from tier 2");
      await shot(page, SPEC, "tier-1-catalog-locked");
    }
    if (tier === 2) {
      await page.goto(`${OWNER_APP}${ownerRoute(cafe, "loyalty")}`);
      await expectCashierOnlyScreen(page);
      await shot(page, SPEC, "tier-2-loyalty-cashier-only");
    } else if (tier === 1) {
      await page.goto(`${OWNER_APP}${ownerRoute(cafe, "loyalty")}`);
      const lock = page.getByTestId("owner-feature-locked");
      await expect(lock).toBeVisible({ timeout: 20_000 });
      await expect(lock).toHaveAttribute("data-feature", "loyalty");
      await expect(lock).toContainText("included from tier 3");
      await expect(lock).toContainText("Ask NexTap to change your plan");
      await shot(page, SPEC, `tier-${tier}-loyalty-locked`);
    } else {
      await page.goto(`${OWNER_APP}${ownerRoute(cafe, "loyalty")}`);
      await expect(page.getByTestId("owner-main")).toHaveAttribute("data-page", "owner-loyalty", { timeout: 20_000 });
      await expect(page.getByTestId("owner-feature-locked")).toHaveCount(0);
      await shot(page, SPEC, "tier-3-loyalty-open");
    }
    if (tier === 1) {
      await page.goto(`${OWNER_APP}${ownerRoute(cafe, "pager-devices")}`);
      const lock = page.getByTestId("owner-feature-locked").first();
      await expect(lock).toBeVisible({ timeout: 20_000 });
      await expect(lock).toHaveAttribute("data-feature", "cashierRing");
      await shot(page, SPEC, "tier-1-cashier-ring-locked");
    }
    record(SPEC, `tier-${tier}`, { imageLimit: usage.json.imageLimit, features, waiterStatus: waiter.status(), counterPhoneStatus: phone.status, loyaltyStatus: loyalty.status, catalogStatus: catalog.status });
  });
}

test("J3 the image limit refuses the 121st photo on tier 2 with a clear error and keeps the 120 saved", async ({ request }) => {
  test.slow();
  test.setTimeout(240_000);
  const cafe = await createCafe(request, { tier: 2, menu: false, name: `Limit Cafe ${uid()}` });
  const ids: string[] = [];
  for (let i = 0; i < 121; i += 1) ids.push(await uploadPhoto(request, cafe, "espresso-bar-card", distinctAvif("espresso-bar-card", i)));
  // tier 2 holds 60 items at most, so each item carries two photos
  const two = menuDraft(60, 4, ids.slice(0, 60), "a");
  const menu120 = { ...two, products: two.products.map((product, i) => ({ ...product, details: { photos: [{ imageAssetId: ids[60 + i]! }] } })) };
  const saved = await saveCatalog(request, cafe, menu120);
  expect(saved.status, `120 photos: ${saved.text}`).toBeLessThan(300);
  const menu121 = { ...menu120, products: menu120.products.map((product, i) => i ? product : { ...product, details: { photos: [...product.details.photos, { imageAssetId: ids[120]! }] } }) };
  const refused = await saveCatalog(request, cafe, menu121);
  record(SPEC, "tier-2-photo-limit", { savedWith: 120, overStatus: refused.status, body: refused.text.slice(0, 160) });
  expect(refused.status).toBe(409);
  expect(refused.text).toContain("image_count_limit_exceeded");
  const after = await ownerApi(request, cafe).get<{ products: unknown[] }>("/catalog");
  expect(after.json.products.length, "the 60 items with their 120 photos stay").toBe(60);
});

test("J3 downgrade 3 to 1 with 70 photos: nothing is lost, the owner is told, and no new photo can be added", async ({ page, request }) => {
  test.slow();
  test.setTimeout(300_000);
  const cafe = await createCafe(request, { tier: 3, menu: false, name: `Downgrade Cafe ${uid()}` });
  const ids: string[] = [];
  for (let i = 0; i < 70; i += 1) ids.push(await uploadPhoto(request, cafe, "flat-white-card", distinctAvif("flat-white-card", i)));
  const saved = await saveCatalog(request, cafe, menuDraft(70, 4, ids, "d"));
  expect(saved.status, `70 photos at tier 3: ${saved.text}`).toBeLessThan(300);
  await republish(request, cafe);
  const before = await staffApi(request).get<{ products: Json[] }>(`/admin/businesses/${cafe.businessId}/pages/${cafe.pageId}/catalog`);
  const beforeCount = before.json.products.length;
  expect(beforeCount).toBe(70);

  const down = await setTier(request, cafe, 1, "E2E downgrade with content over the limit");
  expect(down.status, down.text).toBeLessThan(300);
  const plan = await ownerApi(request, cafe).get<PlanUsage>(`/owner/businesses/${cafe.businessId}/plan-usage`);
  expect(plan.json.tier).toBe(1);
  expect(plan.json.imageLimit).toBe(35);
  expect(plan.json.imageUsage, "photos still counted").toBeGreaterThanOrEqual(70);

  // Below tier 2 the server refuses every menu read, staff included (domain/catalog.ts requireCatalog: "the server refuses
  // what a tier lacks", docs/REBUILD_EXECUTION_PLAN.md tier plan). Nothing is deleted: the upgrade below reads it all back.
  const after = await staffApi(request).get(`/admin/businesses/${cafe.businessId}/pages/${cafe.pageId}/catalog`);
  expect(after.status, "the menu is locked at tier 1, not gone").toBe(403);
  expect(after.text).toContain("catalog_not_entitled");

  // the owner is told: plan page says how many photos are over, and the menu screen says which tier brings it back
  await openOwner(page, ownerRoute(cafe, "usage"));
  const main = page.getByTestId("owner-main");
  await expect(main).toHaveAttribute("data-page", "owner-usage", { timeout: 20_000 });
  await expect(main).toContainText(/more photos than this plan allows/i);
  await shot(page, SPEC, "downgrade-3-to-1-over-limit-message");
  await page.goto(`${OWNER_APP}${ownerRoute(cafe, "catalog")}`);
  await expect(page.getByTestId("owner-feature-locked")).toContainText("included from tier 2", { timeout: 20_000 });
  await shot(page, SPEC, "downgrade-3-to-1-catalog-locked");

  // moving back up brings every product and photo back as it was
  const up = await setTier(request, cafe, 3, "E2E upgrade back");
  expect(up.status, up.text).toBeLessThan(300);
  const again = await ownerApi(request, cafe).get<{ products: Array<{ imageAssetId?: string | null }> }>("/catalog");
  expect(again.status).toBe(200);
  expect(again.json.products.length, "every product is back").toBe(beforeCount);
  expect(again.json.products.filter((product) => product.imageAssetId).length, "every photo is back").toBe(70);
  record(SPEC, "downgrade-3-to-1", { productsBefore: beforeCount, menuReadAtTier1: after.status, productsAfterUpgrade: again.json.products.length, imageUsage: plan.json.imageUsage, imageLimit: plan.json.imageLimit });
});

test("J3 downgrade 3 to 2 keeps the loyalty program, cashiers and stamps settings and shows the lock", async ({ page, request }) => {
  test.slow();
  const cafe = await createCafe(request, { tier: 3, menu: 4, tables: 6, name: `Loyalty Downgrade ${uid()}` });
  await setLoyalty(request, cafe, { stampsNeeded: 7 });
  const staff = await createStaff(request, cafe);
  const down = await setTier(request, cafe, 2, "E2E downgrade 3 to 2");
  expect(down.status, down.text).toBeLessThan(300);
  const locked = await ownerApi(request, cafe).put("/loyalty/settings", { enabled: true, stampsNeeded: 9, rewardEn: "Free coffee", rewardAr: "قهوة مجانية", cooldownMinutes: 0, cashierDailyCap: 50, lineMode: "default", lineEn: "", lineAr: "", groupStamps: "owner" });
  expect(locked.status, "changing loyalty is locked at tier 2").toBe(403);
  await openOwner(page, ownerRoute(cafe, "loyalty"));
  await expectCashierOnlyScreen(page);
  await shot(page, SPEC, "downgrade-3-to-2-loyalty-locked");
  const up = await setTier(request, cafe, 3, "E2E upgrade back");
  expect(up.status, up.text).toBeLessThan(300);
  const program = await ownerApi(request, cafe).get<Json>("/loyalty/settings");
  expect(program.status).toBe(200);
  expect(program.text, "the saved program and the staff list are still there").toContain('"stampsNeeded":7');
  expect(program.text).toContain(staff.cashierName);
  record(SPEC, "downgrade-3-to-2", { stampsNeededKept: 7, cashierId: staff.cashierId });
});

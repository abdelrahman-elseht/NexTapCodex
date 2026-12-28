// An item offer saved in the page editor waits for a Publish: on a later visit (another screen, or a reload) "Your page"
// still has Publish and Home still says changes are not published, and publishing puts the new price on the guest menu and
// in the cart. In English at 390 px and Arabic at 320 px.
import { expect, test, type Page } from "@playwright/test";
import { createCafe, hasHorizontalScroll, isPhoneProject, openOwner, ownerRoute, shot, specName, WORKER } from "./journey-helpers";
import { addItem, openGuest, tab } from "./journey-guest";

const WORDS = {
  en: { width: 390, item: "Flat white", more: "Everything else", add: "Add offer", use: "Use this item", price: /Offer price/, save: "Save offer", close: "Close", publish: "Publish", home: "Home", page: "Your page", nav: "Main menu", waiting: "Changes not published" },
  ar: { width: 320, item: "فلات وايت", more: "كل الباقي", add: "إضافة عرض", use: "استخدم هذا الصنف", price: /سعر العرض/, save: "احفظ العرض", close: "إغلاق", publish: "نشر", home: "الرئيسية", page: "صفحتك", nav: "القائمة الرئيسية", waiting: "تغييرات لم تُنشر" },
} as const;

const tabTo = (page: Page, nav: string, name: string) => page.getByRole("navigation", { name: nav }).getByRole("link", { name, exact: true }).click();
const publish = (page: Page, name: string) => page.getByTestId("page-bar").getByRole("button", { name, exact: true });

test.describe("an item offer saved and not published", () => {
  test.beforeEach(() => test.skip(!isPhoneProject(test.info()), "phone screens"));
  // a request still on its way when a test ends must not fail it (the proxy in local-worker.ts answers on the closing page)
  test.afterEach(({ page }) => page.unrouteAll({ behavior: "ignoreErrors" }));

  for (const lang of ["en", "ar"] as const) {
    test(`can still be published on a later visit and then reaches the guest (${lang})`, async ({ page, request, context }) => {
      const t = WORDS[lang];
      const cafe = await createCafe(request, { name: "Nour Coffee" });
      await page.setViewportSize({ width: t.width, height: t.width === 320 ? 640 : 844 });
      await page.addInitScript((value) => window.localStorage.setItem("nextap.owner.locale", value), lang);
      const guestPage = async () => (await request.get(`${WORKER}/local/live/b/${cafe.slug}`)).text();
      const before = await guestPage();

      await openOwner(page, ownerRoute(cafe, "pages"));
      await page.getByRole("button", { name: t.more }).click();
      await page.locator('[data-help="part.catalog-offers"]').click();
      await page.getByRole("button", { name: t.add }).click();
      await page.locator('[role="dialog"], main').getByRole("button", { name: new RegExp(t.item) }).first().click();
      await page.getByRole("button", { name: t.use }).click();
      await page.getByLabel(t.price).fill("35");
      await page.getByRole("button", { name: t.save }).click();
      await expect(publish(page, t.publish)).toBeVisible();
      await page.getByRole("button", { name: t.close, exact: true }).last().click();
      expect(await guestPage()).toBe(before);

      // another screen and back
      await tabTo(page, t.nav, t.home);
      await expect(page.getByTestId("home-changes")).toContainText(t.waiting);
      await tabTo(page, t.nav, t.page);
      await expect(publish(page, t.publish)).toBeVisible();
      // and a fresh start of the app
      await page.reload();
      await expect(publish(page, t.publish)).toBeVisible();
      expect(await hasHorizontalScroll(page)).toBe(false);
      await shot(page, specName(test.info()), `offer-waiting-${lang}-${t.width}`);

      await publish(page, t.publish).click();
      // the café's page already follows order times, so it goes with no window first (owner-unsent-changes covers the window)
      await expect.poll(guestPage).not.toBe(before);
      await expect(page.getByRole("dialog")).toHaveCount(0);
      await expect(publish(page, t.publish)).toHaveCount(0);
      await page.reload();
      await expect(page.getByRole("button", { name: t.more })).toBeVisible();
      await expect(publish(page, t.publish)).toHaveCount(0);

      // the guest page is written in the page's own language (English) whatever the owner's app speaks
      const guest = await context.newPage();
      await openGuest(guest, cafe.slug);
      await addItem(guest, "Flat white");
      await tab(guest, 2).click();
      // 35 plus the café's 12% table service and 14% tax; the old 65 would read 82.99
      await expect.poll(async () => Number(await guest.locator(".cart-sum-total flow-number").getAttribute("value"))).toBe(44.69);
    });
  }
});

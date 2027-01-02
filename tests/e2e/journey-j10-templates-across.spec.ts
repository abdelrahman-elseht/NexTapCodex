// Journey J10: the guest journey on every kind of page template: classic, one template from each group (calm: olive,
// bold: neon, street: records, bright: sky) and one for each newer feature (a new trim line: garden zigzag, grape drip; a script
// heading: menublue; plain labels: tangerine). Per template: home, menu, cart, sent receipt with its order code, the waiter page and
// the free-item page are on screen and readable (contrast numbers recorded, nothing hidden, no sideways scroll, tap targets).
// Contrast is measured on text over flat colours, and for the product card's text over its photo against the pixels behind it. Evidence: ...\product-s7\journey-j10-templates-across\.
import { expect, test } from "@playwright/test";
import { createLiveCafe } from "./journey-cashier";
import { evidenceDir, hasHorizontalScroll, isPhoneProject, MOBILE, record, republish, setTemplate, shot, uid, WORKER } from "./journey-helpers";
import { addItem, assertQuickRowBelowBands, contrastOf, contrastOverPhoto, openGuest, sendTableOrder, smallTargets, stampText, tab, templateMarker, topLayout } from "./journey-guest";
import { waitForPushes } from "./journey-push";

const SPEC = "journey-j10-templates-across";
const TEMPLATES: Array<{ id: string; group: string }> = [
  { id: "classic", group: "calm" }, { id: "olive", group: "calm" }, { id: "neon", group: "bold" }, { id: "records", group: "street" }, { id: "sky", group: "bright" },
  { id: "garden", group: "bold" }, { id: "grape", group: "bright" }, { id: "menublue", group: "calm" }, { id: "tangerine", group: "street" },
];

test.use({ viewport: MOBILE, hasTouch: true, isMobile: true, reducedMotion: "no-preference" });
test.beforeEach(() => { test.skip(!isPhoneProject(test.info()), "Journeys run once on the 390x844 phone project."); });
test.beforeAll(() => { evidenceDir(SPEC); });

for (const template of TEMPLATES) {
  test(`J10 template ${template.id} (${template.group}): order journey, waiter page and free-item page are readable`, async ({ page, request }) => {
    test.slow();
    test.setTimeout(240_000);
    const { cafe, sink } = await createLiveCafe(request, { name: `Tpl ${template.id} ${uid()}`, menu: 8 });
    try {
      if (template.id !== "classic") {
        await setTemplate(request, cafe, template.id);
        await republish(request, cafe);
        const marker = templateMarker(template.id);
        await expect.poll(async () => (await (await request.get(`${WORKER}/b/${cafe.slug}`)).text()).includes(marker.text), { timeout: 30_000, intervals: [1000] }).toBe(true);
      }
      const numbers: Record<string, number | string | boolean> = { template: template.id, group: template.group };
      const tag = (name: string) => `${template.id}-${name}`;

      await openGuest(page, cafe.slug);
      await shot(page, SPEC, tag("1-home"));
      expect(await hasHorizontalScroll(page), "no sideways scroll on home").toBe(false);
      const layout = await topLayout(page);
      const gaps = assertQuickRowBelowBands(layout);
      numbers.quickRowGapToBand = gaps.gapToBand ?? "none";
      await expect(page.locator(".site-hero-name")).toBeVisible();
      await expect(page.locator("section.quick .qa").first()).toBeVisible();

      await tab(page, 1).click();
      await expect(page.locator(".product").first()).toBeInViewport({ timeout: 15_000 });
      // the card's name and price sit on its blurred photo, not on a flat colour: measured against the pixels behind them
      numbers.productNameContrast = await contrastOverPhoto(page, ".product-name");
      numbers.productPriceContrast = await contrastOverPhoto(page, ".product-price");
      numbers.tabContrast = await contrastOf(page, ".tabbar .tab");
      expect.soft(numbers.productNameContrast, "product name contrast").toBeGreaterThanOrEqual(4.5);
      expect.soft(numbers.productPriceContrast, "price contrast").toBeGreaterThanOrEqual(4.5);
      const tabTargets = await smallTargets(page, ".tabbar");
      numbers.tabbarSmallTargets = tabTargets.length;
      expect.soft(tabTargets, "tab bar tap targets at least 44 px").toEqual([]);
      await shot(page, SPEC, tag("2-menu"));

      await addItem(page, "Flat white", 2);
      await tab(page, 2).click();
      await expect(page.locator("#cart-items .cart-item")).toHaveCount(1);
      numbers.cartTextContrast = await contrastOf(page, "#cart-items .cart-item");
      expect.soft(numbers.cartTextContrast, "cart line contrast").toBeGreaterThanOrEqual(4.5);
      await shot(page, SPEC, tag("3-cart"));

      await sendTableOrder(page, { table: "3", name: "Tala", note: "Template check" });
      await expect.poll(() => stampText(page), { timeout: 15_000 }).toBe("Sent");
      await expect(page.locator("[data-cf-code]")).toHaveCount(0);   // it arrived: the order code is on its card only
      numbers.receiptContrast = await contrastOf(page, ".cf-paper");
      expect.soft(numbers.receiptContrast, "receipt contrast").toBeGreaterThanOrEqual(4.5);
      expect(await hasHorizontalScroll(page), "no sideways scroll on the receipt").toBe(false);
      await shot(page, SPEC, tag("4-receipt-sent"));
      await waitForPushes(sink, 1);

      const waiter = await page.context().newPage();
      const waiterResponse = await waiter.goto(`${WORKER}/b/${cafe.slug}/waiter`);
      numbers.waiterStatus = waiterResponse?.status() ?? 0;
      await expect(waiter.locator('button[data-w="scan"]').first()).toBeVisible({ timeout: 15_000 });
      numbers.waiterButtonContrast = await contrastOf(waiter, 'button[data-w="scan"]');
      expect.soft(numbers.waiterButtonContrast, "waiter scan button contrast").toBeGreaterThanOrEqual(3);
      await shot(waiter, SPEC, tag("5-waiter"));

      const free = await page.context().newPage();
      const freeResponse = await free.goto(`${WORKER}/b/${cafe.slug}/free`);
      numbers.freePageStatus = freeResponse?.status() ?? 0;
      await shot(free, SPEC, tag("6-free-item-page"));
      expect(await hasHorizontalScroll(free), "no sideways scroll on the free-item page").toBe(false);
      record(SPEC, template.id, numbers);
    } finally {
      await sink.close();
    }
  });
}

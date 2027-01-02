// Journey J17: an owner's special menu that ended, used again with new dates, saved and published from the Menu times page, then read
// on the guest page on a day and hour it runs, outside its hours, and after its last day. Real local Worker and its own publish; only the
// guest phone's clock is set. Excludes the sheet's words and refusals (tests/ui/owner/menu-times.test.tsx) and the time rule itself
// (tests/unit/menu-times.test.ts).
import { expect, test, type Page } from "@playwright/test";
import { createCafe, isPhoneProject, MOBILE, openOwner, ownerApi, ownerRoute, republish } from "./journey-helpers";
import { itemCard, openGuest, tab } from "./journey-guest";

test.use({ viewport: MOBILE, serviceWorkers: "block" });
test.beforeEach(() => { test.skip(!isPhoneProject(test.info()), "Journeys run once on the 390x844 phone project."); test.setTimeout(240_000); });

/** The date so many days from today on the café's clock. */
const dateIn = (days: number) => {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  return new Date(Date.parse(`${today}T00:00:00Z`) + days * 864e5).toISOString().slice(0, 10);
};
type Product = { title: { en: string }; times?: string[] | null };
type Catalog = { revision: number; publishedRevision?: number; categories: unknown[]; products: Product[]; menuTimes?: Array<Record<string, unknown>> };

/** Whether the guest can add each item at this moment: what is off now has no + on its card. */
async function canAdd(page: Page, slug: string, at: string, names: string[]) {
  await page.clock.setFixedTime(new Date(at));
  await openGuest(page, slug);
  await tab(page, 1).click();
  const found: boolean[] = [];
  for (const name of names) {
    const card = await itemCard(page, name);
    found.push(await card.count() > 0 && await card.locator("xpath=..").locator(".product-add").isVisible());
  }
  return found;
}

test("a special menu that ended is used again with new dates, published, and runs for guests until its last day", async ({ page, browser, request }) => {
  const cafe = await createCafe(request, { tier: 3, menu: 6, categories: 3 }), owner = ownerApi(request, cafe);
  const start = (await owner.get<Catalog>("/catalog")).json, [special, usual] = start.products.map((product) => product.title.en) as [string, string];
  // noon to 8 PM, only its one item; it ended a few days ago
  const menu = { id: "feast", name: { en: "Feast menu", ar: "قائمة الوليمة" }, hours: [[720, 1200]], only: true };
  const saved = await owner.put("/catalog", { expectedRevision: start.revision, categories: start.categories, menuTimes: [{ ...menu, from: dateIn(-9), to: dateIn(-5) }],
    products: start.products.map((product, at) => at ? product : { ...product, times: [menu.id] }) });
  expect(saved.status, saved.text).toBeLessThan(300);
  await republish(request, cafe);

  const sent: number[] = [];
  page.on("response", (response) => { if (response.url().endsWith("/catalog/publish")) sent.push(response.status()); });
  // A machine with no network but its own (a sandbox) tells the browser it is offline, and the app then rightly publishes nothing.
  await page.addInitScript(() => Object.defineProperty(Navigator.prototype, "onLine", { get: () => true }));
  await openOwner(page, ownerRoute(cafe, "catalog?view=times"));
  const row = page.locator(`[data-menu="${menu.id}"]`), publish = page.locator('[data-help="catalog.publish"]');
  await expect(row).toContainText("Ended", { timeout: 60_000 });
  await expect(publish).toHaveCount(0);
  await row.getByTestId("menu-head").click();
  await row.getByTestId("menu-edit").click();
  await page.locator('input[data-date="from"]').fill(dateIn(1));
  await page.locator('input[data-date="to"]').fill(dateIn(2));
  await page.getByTestId("menu-next").click();
  await page.getByTestId("menu-save").click();
  await expect(row).not.toContainText("Ended");
  await expect(publish).toBeEnabled();
  await expect(page.getByTestId("catalog-publish-status")).toBeEmpty();   // nothing is said of a publish before one is pressed
  expect(sent).toEqual([]);
  await publish.click();
  await expect(page.getByTestId("catalog-publish-status")).toContainText("Published.", { timeout: 30_000 });
  expect(sent).toEqual([200]);
  await expect(publish).toHaveCount(0);
  expect((await owner.get<Catalog>("/catalog")).json.menuTimes).toEqual([{ ...menu, from: dateIn(1), to: dateIn(2) }]);

  const phone = await browser.newContext({ viewport: MOBILE, hasTouch: true, isMobile: true, serviceWorkers: "block" }), guest = await phone.newPage();
  // 13:00 UTC is 3 or 4 PM in Cairo, and 06:00 UTC is 8 or 9 AM
  const shown = { running: [true, false], not: [false, true] };
  expect(await canAdd(guest, cafe.slug, `${dateIn(2)}T13:00:00Z`, [special, usual]), "on its last day").toEqual(shown.running);
  expect(await canAdd(guest, cafe.slug, `${dateIn(2)}T06:00:00Z`, [special, usual]), "before its hours").toEqual(shown.not);
  expect(await canAdd(guest, cafe.slug, `${dateIn(3)}T13:00:00Z`, [special, usual]), "the day after").toEqual(shown.not);
  await phone.close();
});

// Journey J7: the waiter page /b/<slug>/waiter (tier 2 and up): a pasted order code is added, listed, marked done, refused when
// too old or ahead or off the menu, and tier 1 has no waiter page. The camera is switched off here (headless has none), so the
// scan window shows its paste box, the same path a waiter uses with the phone's own camera app. Evidence: ...\product-s7\journey-j7-waiter\.
import { expect, test, type Page } from "@playwright/test";
import { createCafe, evidenceDir, isPhoneProject, MOBILE, record, shot, uid, WORKER } from "./journey-helpers";
import { makeOrderCode } from "./journey-guest";

const SPEC = "journey-j7-waiter";

test.use({ viewport: MOBILE, hasTouch: true, isMobile: true, reducedMotion: "no-preference" });
test.beforeEach(({ page }) => {
  test.skip(!isPhoneProject(test.info()), "Journeys run once on the 390x844 phone project.");
  return page.addInitScript(() => { Object.defineProperty(navigator, "mediaDevices", { value: undefined, configurable: true }); });
});
test.beforeAll(() => { evidenceDir(SPEC); });

/** Opens the scan window, pastes the code, and returns the line the page says: the page status once the window closes, or the window's own line when the text is not an order code. */
async function pasteCode(page: Page, code: string): Promise<string> {
  await page.locator('button[data-w="scan"]').first().click();
  const dialog = page.locator("[data-w-dialog]");
  await expect(dialog).toBeVisible();
  await dialog.locator("textarea[data-w-code]").fill(code);
  await dialog.locator('button[data-w="typed"]').click();
  await expect.poll(async () => !(await dialog.isVisible()) || /not an order code/.test(await dialog.innerText()), { timeout: 10_000 }).toBe(true);
  if (await dialog.isVisible()) {
    const line = (await dialog.locator("[data-w-say]").innerText()).trim();
    await dialog.locator('button[data-w="close"]').click();
    return line;
  }
  return (await page.locator("[data-w-status]").innerText()).trim();
}

test("J7 tier 2 waiter page: a pasted order code is added with its table and lines, a second copy is not added twice, Done moves it", async ({ page, request }) => {
  test.slow();
  const cafe = await createCafe(request, { tier: 2, menu: 12, name: `Waiter Cafe ${uid()}` });
  await page.goto(`${WORKER}/b/${cafe.slug}/waiter`);
  await expect(page.locator('button[data-w="scan"]').first()).toBeVisible({ timeout: 20_000 });
  await shot(page, SPEC, "01-waiter-empty");
  const { code, id } = makeOrderCode({ table: "7", lines: [["Flat white", 2], ["Espresso", 1]], name: "Hana", note: "Extra hot" });
  expect(await pasteCode(page, code)).toBe("Order added.");
  const openList = page.locator('[data-w-list="open"]');
  const card = openList.locator(`[data-id="${id}"]`);
  await expect(card).toBeVisible();
  await expect(card).toContainText("Table 7");
  await expect(card).toContainText("Flat white");
  await expect(card).toContainText("Hana");
  await shot(page, SPEC, "02-order-added");
  expect(await pasteCode(page, code), "the same code again").toBe("This order is already in your list.");
  await expect(openList.locator("[data-id]")).toHaveCount(1);
  // "To cashier" opens the window with the total, the code for the cashier, and Done
  await card.locator('button[data-w="show"]').click();
  const inside = page.locator("[data-w-dialog]");
  await expect(inside).toContainText("Table 7 ·");
  await expect(inside.locator("canvas")).toBeVisible();
  await shot(page, SPEC, "02b-to-cashier");
  await inside.locator('button[data-w="toggle"]').click();
  // the Done list is folded until it is pressed
  await page.locator('button[data-w="donelist"]').click();
  await expect(page.locator(`[data-w-list="done"] [data-id="${id}"]`)).toBeVisible();
  await expect(openList.locator("[data-id]")).toHaveCount(0);
  await shot(page, SPEC, "03-order-done");
  record(SPEC, "waiter-add-done", { orderId: id, added: true, duplicateRefused: true });
});

test("J7 the page clock decides: a code 3 hours old and one 20 minutes ahead are refused with their own lines, a code with an unknown item too", async ({ page, request }) => {
  test.slow();
  const cafe = await createCafe(request, { tier: 2, pro: true, menu: 12, name: `Waiter Age ${uid()}` });
  await page.goto(`${WORKER}/b/${cafe.slug}/waiter`);
  await expect(page.locator('button[data-w="scan"]').first()).toBeVisible({ timeout: 20_000 });
  const now = Date.now();
  const old = await pasteCode(page, makeOrderCode({ table: "2", lines: [["Espresso", 1]], orderedAt: now - 3 * 3_600_000 - 10 * 60_000 }).code);
  expect(old).toBe("This order code is more than 3 hours old, so it was not added. Ask the guest to order again.");
  await shot(page, SPEC, "04-refused-too-old");
  const ahead = await pasteCode(page, makeOrderCode({ table: "2", lines: [["Espresso", 1]], orderedAt: now + 20 * 60_000 }).code);
  expect(ahead).toContain("ahead of this phone's clock");
  const unknownItem = await pasteCode(page, makeOrderCode({ table: "2", lines: [["Dragon fruit tonic", 1]] }).code);
  expect(unknownItem).toBe("This order has items that are not on the menu, so it was not added.");
  expect(await pasteCode(page, "hello")).toBe("This is not an order code.");
  await shot(page, SPEC, "05-refused-off-menu");
  await expect(page.locator('[data-w-list="open"] [data-id]')).toHaveCount(0);
  // the same page with its clock moved: a code made now is "3 hours old" three hours and ten minutes later
  const fresh = makeOrderCode({ table: "4", lines: [["Espresso", 1]] });
  await page.clock.install({ time: new Date(now) });
  await page.clock.setFixedTime(new Date(now + 3 * 3_600_000 + 10 * 60_000));
  const later = await pasteCode(page, fresh.code);
  record(SPEC, "waiter-refusals", { old, ahead, unknownItem, laterByClock: later });
  expect(later).toContain("more than 3 hours old");
});

test("J7 tier 1 has no waiter page: a clear page, not a broken one", async ({ page, request }) => {
  const cafe = await createCafe(request, { tier: 1, menu: false, name: `No Waiter ${uid()}` });
  const response = await page.goto(`${WORKER}/b/${cafe.slug}/waiter`);
  expect(response?.status()).toBe(404);
  await expect(page.locator("body")).toContainText("No waiter page");
  await expect(page.locator('button[data-w="scan"]')).toHaveCount(0);
  await shot(page, SPEC, "06-tier-1-no-waiter-page");
});

test.fixme("J7 waiter scans the code with the camera", async () => {
  // Headless Chromium has no camera. The scan window's paste box is the fallback used above; camera scanning needs a real device.
});

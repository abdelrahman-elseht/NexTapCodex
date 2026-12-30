// The numbers typed in the new setup's "ways" and "bill" screens (delivery price, tables, tax, table service) reach the
// published page: typed, gone on, reloaded, published, then read on the Ordering screen and on a guest's bill. A refused
// number leaves the saved one everywhere. It is tried before publishing from the setup's last checkpoint, which finishes
// the café: after that the setup's address leads Home. Synthetic local data only.
//
// The setup keeps a draft in the browser and saves it to the server when a part ends, on "Finish later" and when the page
// is left. This harness answers the owner API with page.route, which never sees a request sent while a page unloads, so
// every save read here is one of the first two.
import { expect, test, type Page } from "@playwright/test";
import { addItem, chooseMode, openGuest } from "./journey-guest";
import { createCafe, isPhoneProject, openOwner, ownerApi, ownerRoute, type Cafe } from "./journey-helpers";

const tags = { tag: "@domain:owner-pages @risk:normal @env:local @mutation:write" };
const week = [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, startMinute: 0, endMinute: 1440, allDay: true }));
const screen = (page: Page) => page.locator('[data-page="owner-setup"]');
const primary = (page: Page) => page.locator('[data-footer="primary"]');
const price = (page: Page) => page.getByTestId("setup-delivery-price");

async function saved(request: Parameters<typeof ownerApi>[0], cafe: Cafe) {
  const owner = ownerApi(request, cafe);
  const draft = await owner.get<{ sections: Array<{ kind: string; content: { orderCharges?: Record<string, Record<string, number>> } }> }>("/draft");
  const pager = await owner.get<{ tableCount: number | null }>("/pager/subscriptions");
  const charges = draft.json.sections.find((section) => section.kind === "profile-view")!.content.orderCharges;
  return { fee: charges?.delivery?.deliveryFeeMinor, tax: charges?.delivery?.taxPercent, service: charges?.onsite?.servicePercent, tables: pager.json.tableCount };
}

/** Puts the setup on one of its screens and opens it. */
async function openSetupAt(page: Page, cafe: Cafe, at: "ways" | "orders-ready") {
  const set = await ownerApi(page.request, cafe).put("/onboarding/progress", { merge: true, resume: { setup: { at, passed: ["page", "menu"], later: [] } } });
  expect(set.status, set.text).toBeLessThan(300);
  await openOwner(page, ownerRoute(cafe, "setup"));
  await expect(screen(page)).toHaveAttribute("data-screen", at);
}

/** The two places outside the setup where the owner and the guest read the delivery price. */
async function expectPublished(page: Page, cafe: Cafe) {
  await page.goto(`http://127.0.0.1:4194${ownerRoute(cafe, "pages")}?view=ordering`);
  await expect(page.locator("body")).toContainText("Delivery price: 20 EGP");
  const guest = await page.context().newPage();
  await openGuest(guest, cafe.slug);
  await addItem(guest, "Flat white");
  await chooseMode(guest, 1);
  const bill = guest.locator("#cart-summary");
  // the amount is a rolling number: its value, not its reels
  await expect(bill.locator(".cart-sum-row", { hasText: "Delivery Fees" }).locator("flow-number")).toHaveAttribute("value", "20.00");
  await expect(bill).toContainText("(10%)");
  await guest.close();
}

test("numbers typed in the setup are still there after a reload and publishing, and a refused price changes nothing", tags, async ({ page, request }, info) => {
  test.skip(!isPhoneProject(info), "the setup is used on a phone");
  test.setTimeout(180_000);
  const cafe = await createCafe(request, { tier: 2, pro: true, profile: {
    openingWeek: { timezone: "Africa/Cairo", intervals: week }, orderModes: ["onsite", "delivery"], orderCharges: {},
  } });
  await page.addInitScript(() => { if (window === window.top) localStorage.setItem("nextap.owner.onboarding.language", "en"); });

  await openSetupAt(page, cafe, "ways");
  await price(page).click();
  await price(page).pressSequentially("20", { delay: 100 });
  await page.getByTestId("setup-tables").click();
  await page.getByTestId("setup-tables").pressSequentially("14", { delay: 100 });
  await primary(page).click();
  await expect(screen(page)).toHaveAttribute("data-screen", "bill");

  await page.getByRole("switch", { name: "Add tax" }).click();
  await page.locator("[data-edit-tax]").click();
  await page.getByTestId("setup-tax").fill("");
  await page.getByTestId("setup-tax").pressSequentially("10", { delay: 100 });
  await page.locator("[data-sheet-done]").click();
  await page.locator('[data-row="service-open"] button').click();
  await page.getByRole("switch", { name: "Add it to table orders" }).click();
  await page.getByTestId("setup-service").fill("");
  await page.getByTestId("setup-service").pressSequentially("8", { delay: 100 });
  await page.locator("[data-sheet-done]").click();
  await expect(page.locator('[data-row="tax"]')).toContainText("Tax 10%");

  // Nothing has ended a part yet, so after the reload the screen and the values come from the browser's copy.
  await page.reload();
  await expect(screen(page)).toHaveAttribute("data-screen", "bill");
  await expect(page.locator('[data-row="tax"]')).toContainText("Tax 10%");
  await expect(page.locator('[data-row="service-open"]')).toContainText("8%");
  await page.getByRole("button", { name: "Back" }).click();
  await expect(price(page)).toHaveValue("20");
  await expect(page.getByTestId("setup-tables")).toHaveValue("14");
  await primary(page).click();
  await expect(screen(page)).toHaveAttribute("data-screen", "bill");

  // On to the end of the part, which saves.
  for (let i = 0; i < 10; i += 1) {
    const at = await screen(page).getAttribute("data-screen");
    if (at === "orders-ready") break;
    const skip = page.locator('[data-footer="skip"]');
    await ((await skip.count()) ? skip : primary(page)).click();
    await expect(screen(page)).not.toHaveAttribute("data-screen", at!);
  }
  await expect(screen(page)).toHaveAttribute("data-screen", "orders-ready");
  await expect.poll(() => saved(request, cafe)).toEqual({ fee: 2000, tax: 10, service: 8, tables: 14 });

  // A price the Worker would refuse stops the screen, and leaving the setup saves the page as it was.
  await openSetupAt(page, cafe, "ways");
  await expect(price(page)).toHaveValue("20");
  await price(page).fill("");
  await price(page).pressSequentially("99999999999", { delay: 30 });
  await primary(page).click();
  await expect(screen(page).getByText("Check the delivery price.")).toBeVisible();
  await expect(screen(page)).toHaveAttribute("data-screen", "ways");
  await page.reload();
  await expect(price(page)).toHaveValue("99999999999");
  await expect(screen(page).getByText("Enter a number in the allowed range.")).toBeVisible();
  await page.locator("[data-steps]").click();
  await page.getByRole("button", { name: "Finish later" }).click();
  await expect(screen(page)).toBeHidden();
  expect(await saved(request, cafe)).toEqual({ fee: 2000, tax: 10, service: 8, tables: 14 });

  // Publishing from the last checkpoint sends the saved numbers, not the refused one.
  await openSetupAt(page, cafe, "orders-ready");
  await primary(page).click();
  await expect(page.locator("[data-published]")).toBeVisible({ timeout: 30_000 });
  await expectPublished(page, cafe);
});

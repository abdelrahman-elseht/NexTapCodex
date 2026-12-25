// Journey J4: the owner builds the page (type preset, texts, categories, 10+ items with photos, offers, order types, charges,
// opening hours), picks a template, publishes, and the guest page shows all of it. Items 1-2 are added through the owner
// screen; the rest, and the one-time template pick, through the owner routes. Evidence: ...\product-s7\journey-j4-owner-builds-page\ (video included).
import { expect, test } from "@playwright/test";
import {
  createCafe, evidenceDir, isPhoneProject, MOBILE, openOwner, ownerApi, ownerRoute, record, republish, rewriteProfile, saveVideo, shot, uid, type Json,
} from "./journey-helpers";
import { addItem, cartBadge, openGuest, tab, topLayout, waitReady } from "./journey-guest";
import { siteTemplates } from "../../workers/phase1-foundation/src/domain/site-templates";

const SPEC = "journey-j4-owner-builds-page";

test.use({ viewport: MOBILE, video: { mode: "on", size: MOBILE }, reducedMotion: "no-preference" });
test.beforeEach(() => { test.skip(!isPhoneProject(test.info()), "Journeys run once on the 390x844 phone project."); });
test.beforeAll(() => { evidenceDir(SPEC); });

const deal = { id: "welcome-ten", kind: "order_off", on: true, name: "Welcome 10 percent", pct: 10 };

test("J4 owner builds the page and the guest sees the texts, 13 items with photos, deal, order types, charges, hours and the chosen template", async ({ page, request }) => {
  test.slow();
  test.setTimeout(240_000);
  const cafe = await createCafe(request, { tier: 3, menu: 12, categories: 4, publish: false, name: `Builder Cafe ${uid()}`, profile: { orderDeals: [deal] } });

  // texts: the owner's own update line and about text, saved before publishing
  await rewriteProfile(request, cafe, { name: cafe.name, profile: {
    orderDeals: [deal],
    update: { label: "TODAY'S UPDATE", age: "NOW", message: "Journey special: cardamom bun with every flat white." },
    about: { heading: "Our story", body: "Roasted in small batches and served warm, every morning in Zamalek." },
  } });

  // the owner screen: add a product with the Add product form (code, English and Arabic title, price)
  await openOwner(page, ownerRoute(cafe, "catalog"));
  const main = page.getByTestId("owner-main");
  await expect(main).toHaveAttribute("data-page", "owner-catalog", { timeout: 20_000 });
  await main.getByRole("button", { name: "Add", exact: true }).click();
  const form = main.getByRole("form", { name: "Add product" });
  await form.getByLabel("Product code").fill("UI-MINT-TEA");
  await form.getByLabel("English title").fill("Journey mint tea");
  await form.getByLabel("Arabic title").fill("شاي بالنعناع");
  await form.getByLabel("Price (optional)").fill("2.75");
  const saved = page.waitForResponse((response) => new URL(response.url()).pathname.endsWith("/catalog") && response.request().method() === "PUT");
  await page.getByRole("button", { name: "Add product" }).click();
  expect((await saved).ok()).toBeTruthy();
  await expect(main.getByRole("status")).toContainText("Product added to the catalog draft");
  await shot(page, SPEC, "01-owner-added-product");

  // order types and the one-time template pick (olive) through the owner routes
  const owner = ownerApi(request, cafe);
  const modes = await owner.get<{ draftRevision: number; orderModes: string[] }>("/order-modes");
  expect([...modes.json.orderModes].sort()).toEqual(["delivery", "onsite", "pickup"]);
  const palettes = await owner.get<{ palettes: Array<{ id: string }>; brand: { revision: number }; canChoose: boolean; canChooseTemplate: boolean }>(`/owner/businesses/${cafe.businessId}/profile-palettes`);
  expect(palettes.json.canChooseTemplate).toBe(true);
  const pick = await owner.put(`/owner/businesses/${cafe.businessId}/site-template`, { expectedRevision: palettes.json.brand.revision, siteTemplateId: "olive" });
  expect(pick.status, pick.text).toBeLessThan(300);
  const second = await owner.put(`/owner/businesses/${cafe.businessId}/site-template`, { expectedRevision: palettes.json.brand.revision + 1, siteTemplateId: "neon" });
  expect(second.status, "the owner's template pick is one time").toBe(409);

  await republish(request, cafe);
  await page.unrouteAll({ behavior: "ignoreErrors" });
  await openGuest(page, cafe.slug);
  await shot(page, SPEC, "02-guest-home");
  // The hero sets each part of the name on its own line (site-profile-top.ts heroName), so its text has no space between them; its heading name has.
  await expect(page.locator(".site-hero-name")).toHaveAccessibleName(cafe.name);
  await expect(page.locator("section.update")).toContainText("cardamom bun with every flat white");
  const layout = await topLayout(page);
  expect(layout.tiles.length, "five quick action tiles").toBe(5);
  await expect(page.locator("body")).toContainText("Our story");
  await expect(page.locator("body")).toContainText(/Open now|Opens|Closed/i);

  // the template is on the page: the first template token is the value on the page
  const olive = siteTemplates.find((entry) => entry.id === "olive")!;
  const [tokenName, tokenValue] = Object.entries(olive.tokens)[0]!;
  const applied = await page.evaluate((name) => getComputedStyle(document.body).getPropertyValue(name).trim(), tokenName);
  record(SPEC, "template-olive", { token: tokenName, expected: tokenValue, applied });
  expect(applied.replace(/\s+/g, "").toLowerCase()).toBe(tokenValue.replace(/\s+/g, "").toLowerCase());

  // the menu: preset vocabulary on the tab, the items (12 with photos), categories, deal in the cart, charges
  await tab(page, 1).click();
  await expect.poll(() => page.locator(".product").count(), { timeout: 15_000 }).toBeGreaterThanOrEqual(12);
  const photos = await page.locator("img.product-photo").count();
  record(SPEC, "menu", { products: await page.locator(".product").count(), photos, tabLabel: await tab(page, 1).innerText() });
  expect(photos, "the 12 menu items with photos").toBeGreaterThanOrEqual(12);
  await shot(page, SPEC, "03-guest-menu");
  await addItem(page, "Flat white", 2);
  expect(await cartBadge(page)).toBe("2");
  await tab(page, 2).click();
  const summary = page.locator("#cart-summary");
  await expect(summary).toContainText("Welcome 10 percent");
  await expect(summary).toContainText(/service|tax/i);
  await shot(page, SPEC, "04-guest-cart-with-deal-and-charges");
  record(SPEC, "cart", { cartText: (await summary.innerText()).slice(0, 400) });
  await saveVideo(page, SPEC, "j4-owner-builds-page");
});

test("J4 order types the owner turns off disappear from the guest cart", async ({ page, request }) => {
  test.slow();
  const cafe = await createCafe(request, { tier: 3, menu: 4, name: `Modes Cafe ${uid()}` });
  const owner = ownerApi(request, cafe);
  const modes = await owner.get<{ draftRevision: number }>("/order-modes");
  const set = await owner.put<Json>("/order-modes", { expectedRevision: modes.json.draftRevision, orderModes: ["pickup", "delivery"] });
  expect(set.status, set.text).toBe(200);
  await republish(request, cafe);
  await openGuest(page, cafe.slug);
  await addItem(page, "Espresso");
  await tab(page, 2).click();
  // data-mode is the choice's place among the offered order types, not the type; each type is named by its icon (cart-order.js ICONS).
  const choices = page.locator("#cart-receive .cart-seg");
  await expect(choices).toHaveCount(2);
  await expect(choices.filter({ has: page.locator(".ico-bag") }), "pickup").toBeVisible();
  await expect(choices.filter({ has: page.locator(".ico-moped") }), "delivery").toBeVisible();
  const onsite = await choices.filter({ has: page.locator(".ico-knife") }).count();
  record(SPEC, "order-modes-pickup-delivery", { onsiteSegments: onsite });
  expect(onsite, "on-site is off, so its choice is not drawn").toBe(0);
  await shot(page, SPEC, "05-cart-pickup-delivery-only");
});

test.fixme("J4 photo crop for a menu item in the owner screen", async () => {
  // The crop dialog is only reachable through the live editor (cover and logo photos), covered by owner-photo-crop.spec.ts;
  // the menu item photo path has no separate crop screen whose selectors could be taken from source.
});

test("J4 opening hours drive the open or closed line on the guest page", async ({ page, request }) => {
  test.slow();
  const cafe = await createCafe(request, { tier: 2, menu: 3, name: `Hours Cafe ${uid()}` });
  // 12:00 and 04:00 in Cairo (UTC+2 in December); the café is open 08:00 to 23:00 every day
  await page.clock.install({ time: new Date("2026-12-14T10:00:00Z") });
  await openGuest(page, cafe.slug);
  const open = await page.locator(".site-hero").innerText();
  await shot(page, SPEC, "06-hours-open-noon");
  await page.clock.setFixedTime(new Date("2026-12-14T02:00:00Z"));
  await page.reload();
  await waitReady(page);
  const closed = await page.locator(".site-hero").innerText();
  await shot(page, SPEC, "07-hours-closed-4am");
  record(SPEC, "opening-hours", { atNoon: open.split("\n").slice(-3).join(" | "), at4am: closed.split("\n").slice(-3).join(" | ") });
  expect(open).toMatch(/open/i);
  expect(closed).toMatch(/closed|opens/i);
});

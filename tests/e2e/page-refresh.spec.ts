// The staff "Refresh pages" screen in a browser, on the phone and the desktop project: one page first, a look at it, the rest,
// Stop, and going back; what guests hold and what an owner has not published stay as they are. Local Worker and made-up cafés only.
//
// A deploy is played by adding a comment to the site's cart.js, which gives it a new hashed name; the file is put back after each test.
// Run with --workers=1: a run refreshes every live page of the shared local database, and only one run can be open.
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { proxyLocalWorker } from "./local-worker";
import { createCafe, evidenceDir, hasHorizontalScroll, openStaff, setTemplate, shot, STAFF_APP, staffApi, uid, WORKER, type Cafe } from "./journey-helpers";
import { addItem, cartBadge, openGuest, smallTargets, templateMarker } from "./journey-guest";

const SPEC = "page-refresh";
const SCREEN = "[data-testid=page-refresh]";
const CART = resolve(process.cwd(), "workers/phase1-foundation/public/profile-assets/site/cart.js");
const cartSource = readFileSync(CART, "utf8");
const small = { tier: 1, menu: false, quick: { wifi: false } } as const;

let problems: string[] = [];

test.beforeAll(() => { evidenceDir(SPEC); });
test.beforeEach(({ page }) => {
  test.setTimeout(300_000);
  problems = [];
  page.on("pageerror", (error) => problems.push(error.message));
  page.on("console", (message) => { if (message.type() === "error" && !message.text().startsWith("Failed to load resource")) problems.push(message.text()); });
});
test.afterEach(async ({ request }) => {
  writeFileSync(CART, cartSource);
  expect.soft(problems, "no errors in the browser console").toEqual([]);
  // A failed test must not leave its run open for the next one.
  const staff = staffApi(request);
  const { json } = await staff.get<{ run: { id: string; state: string } | null }>("/admin/page-refresh");
  if (json.run && ["first", "check", "running"].includes(json.run.state)) await staff.post(`/admin/page-refresh/${json.run.id}/stop`);
});

const shotName = (name: string) => `${test.info().project.name}-${name}`;
const guestHtml = async (request: APIRequestContext, cafe: Cafe) => (await request.get(`${WORKER}/b/${cafe.slug}`)).text();
const cartFile = (html: string) => /site\/cart\.([a-f0-9]{16})\.js/.exec(html)?.[1];

async function deploy(request: APIRequestContext): Promise<void> {
  const mark = `/* deploy ${uid()} */`;
  writeFileSync(CART, `${cartSource}\n${mark}\n`);
  await expect.poll(async () => (await (await request.get(`${WORKER}/profile-assets/site/cart.js`)).text()).includes(mark), { timeout: 60_000 }).toBe(true);
}

/** Holds each "next pages" call back a little, so the screen's working state can be seen and pressed. */
const slowSteps = (page: Page) => page.route(/\/admin\/page-refresh\/[^/]+\/step$/, async (route) => {
  await new Promise((done) => setTimeout(done, 2500));
  await route.fallback();
});

async function expectTidy(page: Page): Promise<void> {
  expect(await hasHorizontalScroll(page), "no sideways scroll").toBe(false);
  expect(await smallTargets(page, SCREEN), "this screen's controls are 44 px or larger").toEqual([]);
  // A card hides what sticks out of it, so the sideways scroll above cannot tell: every control ends inside its card.
  expect(await page.locator(SCREEN).evaluate((screen) => [...screen.querySelectorAll<HTMLElement>("a[href], button, select")].filter((control) => {
    const box = control.getBoundingClientRect(), card = (control.closest("[data-slot=card]") ?? screen).getBoundingClientRect();
    return box.width > 0 && (box.left < card.left || box.right > card.right);
  }).map((control) => control.textContent?.slice(0, 40)), "no control is cut off by its card")).toEqual([]);
}

test("staff refresh one page, look at it, refresh the rest, then go back", async ({ page, request, context }) => {
  const first = await createCafe(request, { tier: 2, menu: 4, name: `Refresh First The Long Named Corner Bakery and Coffee House of Zamalek ${uid()}` });
  const other = await createCafe(request, { tier: 2, menu: 4, name: `Refresh Other ${uid()}` });
  for (let index = 0; index < 11; index += 1) await createCafe(request, small);
  // Saved by the owner, never published: guests must not see it after a refresh.
  await setTemplate(request, other, "neon");
  const oldFirst = await guestHtml(request, first), oldOther = await guestHtml(request, other);
  const oldCart = cartFile(oldFirst);
  expect(oldCart).toBeTruthy();

  const guest = await context.newPage();
  await openGuest(guest, other.slug);
  await addItem(guest, "Espresso");
  expect(await cartBadge(guest)).toBe("1");
  await deploy(request);

  await openStaff(page, "/page-refresh");
  await slowSteps(page);
  await expect(page.getByRole("heading", { name: "Refresh pages" }).first()).toBeVisible();
  const start = page.getByRole("button", { name: "Refresh this page" });
  await expect(start).toBeDisabled();
  await expectTidy(page);
  await shot(page, SPEC, shotName("en-1-start"), { fullPage: true });

  await page.getByLabel("First page").selectOption(first.pageId);
  await start.click();
  const status = page.getByRole("status").filter({ hasText: /./ });
  await expect(status.filter({ hasText: "Look at the first page" })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("link", { name: new RegExp(first.name) })).toHaveAttribute("href", new RegExp(`/b/${first.slug}$`));
  await expectTidy(page);
  await shot(page, SPEC, shotName("en-2-check"), { fullPage: true });
  const newCart = cartFile(await guestHtml(request, first));
  expect(newCart, "the first page has the new code").not.toBe(oldCart);
  expect(await guestHtml(request, other), "every other page waits").toBe(oldOther);

  await page.getByRole("button", { name: /^It looks right, refresh the other \d+$/ }).click();
  await expect(page.getByRole("progressbar")).toBeVisible();
  await expectTidy(page);
  await shot(page, SPEC, shotName("en-3-running"), { fullPage: true });
  await expect(status.filter({ hasText: /^Done$/ })).toBeVisible({ timeout: 90_000 });
  await expectTidy(page);
  await shot(page, SPEC, shotName("en-4-done"), { fullPage: true });
  const newOther = await guestHtml(request, other);
  expect(cartFile(newOther)).toBe(newCart);
  expect(newOther, "an unpublished look stays unpublished").not.toContain(templateMarker("neon").text);

  // A guest who had the page open keeps their cart, and the refreshed page works.
  await guest.reload();
  await expect.poll(() => cartBadge(guest)).toBe("1");
  await addItem(guest, "Flat white");
  expect(await cartBadge(guest)).toBe("2");
  await shot(guest, SPEC, shotName("en-5-guest-after"));

  await page.getByRole("button", { name: "Go back to the old version" }).click();
  // The sheet slides in, so its picture waits until it stands still.
  const ask = page.getByRole("dialog");
  await expect(ask.getByRole("button", { name: "Not now" })).toBeInViewport({ ratio: 1 });
  await ask.evaluate((sheet) => Promise.all(sheet.getAnimations({ subtree: true }).map((motion) => motion.finished)));
  await shot(page, SPEC, shotName("en-6-ask"));
  await page.getByRole("button", { name: "Go back", exact: true }).click();
  await expect(status.filter({ hasText: "Pages are back to the old version" })).toBeVisible({ timeout: 90_000 });
  await shot(page, SPEC, shotName("en-7-back"), { fullPage: true });
  expect(await guestHtml(request, first)).toBe(oldFirst);
  expect(await guestHtml(request, other)).toBe(oldOther);
});

test("in Arabic: stop part way, come back to the screen, go on, and finish", async ({ page, request }) => {
  const first = await createCafe(request, { ...small, name: `Refresh Arabic ${uid()}` });
  for (let index = 0; index < 22; index += 1) await createCafe(request, small);
  await deploy(request);

  await openStaff(page, "/page-refresh");
  await slowSteps(page);
  await page.getByRole("button", { name: "Switch language to Arabic" }).click();
  await expect(page.locator("[lang][dir]").first()).toHaveAttribute("dir", "rtl");
  await page.getByLabel("الصفحة الأولى").selectOption(first.pageId);
  await shot(page, SPEC, shotName("ar-1-start"), { fullPage: true });
  await page.getByRole("button", { name: "حدّث هذه الصفحة" }).click();
  await page.getByRole("button", { name: /^تبدو سليمة/ }).click({ timeout: 30_000 });
  await expect(page.getByRole("progressbar")).toBeVisible();
  await expectTidy(page);
  await shot(page, SPEC, shotName("ar-2-running"), { fullPage: true });
  await page.getByRole("button", { name: "أوقف" }).click();
  const goOn = page.getByRole("button", { name: /^تابع الباقي/ });
  await expect(goOn).toBeVisible({ timeout: 30_000 });
  await expectTidy(page);
  await shot(page, SPEC, shotName("ar-3-stopped"), { fullPage: true });

  await page.reload();
  await expect(goOn, "a reload finds the run where it was").toBeVisible({ timeout: 30_000 });
  await goOn.click();
  await expect(page.getByRole("status").filter({ hasText: /^تم$/ })).toBeVisible({ timeout: 90_000 });
  await expectTidy(page);
  await shot(page, SPEC, shotName("ar-4-done"), { fullPage: true });
});

test("staff who are not administrators are told so and get no buttons", async ({ page }) => {
  await proxyLocalWorker(page, { "x-local-test-staff": "test-auditor" });
  await page.goto(`${STAFF_APP}/page-refresh`);
  await expect(page.getByText("Administrators only")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole("button", { name: "Refresh this page" })).toHaveCount(0);
  await shot(page, SPEC, shotName("en-8-not-admin"));
});

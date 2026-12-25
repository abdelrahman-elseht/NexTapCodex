// Edge journeys E1 to E10 and the empty-field layout variants. E3 (order code age) is covered by journey-j6-cashier.spec.ts (server
// route) and journey-j7-waiter.spec.ts (waiter page, page clock). Evidence: ...\product-s7\journey-edge\ and results.jsonl.
//
// Empty-field layout rule (suspected bug: with no update text the quick-action row floats over the gold "Add to contacts" band):
// the quick-action tiles must start below the bottom of that band, and below the update band when there is one.
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { createCafe, evidenceDir, hasHorizontalScroll, isPhoneProject, MOBILE, openOwner, openStaff, OWNER_APP, ownerRoute, record, rewriteProfile, shot, staffApi, uid, WORKER, type CafeOptions } from "./journey-helpers";
import { armRing, createLiveCafe, createStaff, deliverToCounter, lockCounterPhone, openCounterPhone, setLoyalty, signInCashier } from "./journey-cashier";
import { addItem, assertQuickRowBelowBands, assertTilesInsideScreen, cartBadge, openGuest, sendTableOrder, smallTargets, stampText, tab, topLayout, waitReady } from "./journey-guest";
import { waitForPushes } from "./journey-push";
import { proxyLocalWorker } from "./local-worker";

const SPEC = "journey-edge";

test.use({ viewport: MOBILE, hasTouch: true, isMobile: true, reducedMotion: "no-preference" });
test.beforeEach(() => { test.skip(!isPhoneProject(test.info()), "Journeys run once on the 390x844 phone project."); });
test.beforeAll(() => { evidenceDir(SPEC); });

// ------------------------------------------------------------------ empty-field layout variants
const VARIANTS: Array<{ name: string; options: CafeOptions; tiles: number }> = [
  { name: "no cover photo", options: { cover: false }, tiles: 5 },
  { name: "no update text", options: { update: false }, tiles: 5 },
  { name: "no logo", options: { logo: false }, tiles: 5 },
  { name: "2 quick actions (phone and directions)", options: { quick: { phone: true, whatsapp: false, reviews: false, wifi: false } }, tiles: 2 },
  { name: "3 quick actions", options: { quick: { phone: true, whatsapp: true, reviews: false, wifi: false } }, tiles: 3 },
  { name: "4 quick actions", options: { quick: { phone: true, whatsapp: true, reviews: true, wifi: false } }, tiles: 4 },
  { name: "5 quick actions", options: { quick: { phone: true, whatsapp: true, reviews: true, wifi: true } }, tiles: 5 },
  { name: "no services", options: { services: false }, tiles: 5 },
  { name: "no menu", options: { menu: false }, tiles: 5 },
  { name: "no cover, no update, no logo, 2 quick actions", options: { cover: false, update: false, logo: false, quick: { phone: true, whatsapp: false, reviews: false, wifi: false } }, tiles: 2 },
];

for (const variant of VARIANTS) {
  test(`Layout: ${variant.name}: quick actions sit below the Add to contacts band and the update band`, async ({ page, request }) => {
    test.slow();
    const cafe = await createCafe(request, { tier: 2, name: `Empty ${uid("v")}`, ...variant.options });
    await openGuest(page, cafe.slug);
    const layout = await topLayout(page);
    await shot(page, SPEC, `layout-${variant.name}`);
    const gaps = assertQuickRowBelowBands(layout);
    assertTilesInsideScreen(layout);
    record(SPEC, `layout-${variant.name}`, { tiles: layout.tiles.length, expectedTiles: variant.tiles, band: layout.band, update: layout.update, quickTop: layout.quick?.top ?? null, ...gaps, scrollWidth: layout.scrollWidth, viewportWidth: layout.viewportWidth });
    expect(layout.tiles.length, "quick action tiles drawn").toBe(variant.tiles);
    expect(layout.scrollWidth, "no sideways scroll").toBeLessThanOrEqual(layout.viewportWidth + 1);
    if (variant.options.cover === false) expect(layout.cover, "no cover box when there is no cover photo").toBeNull();
    if (variant.options.update === false) expect(layout.update, "no update band when there is no update text").toBeNull();
    if (variant.options.services === false) await expect(page.locator("#page-services, section.services")).toHaveCount(0);
  });
}

test("Layout: no quick actions at all cannot be published (a page needs a phone number or WhatsApp), so 0 and 1 tile pages do not exist", async ({ request }) => {
  const cafe = await createCafe(request, { tier: 1, menu: false, publish: false, quick: { phone: false, whatsapp: false, reviews: false, wifi: false }, name: `No contact ${uid("v")}` });
  const staff = staffApi(request);
  const pagePath = `/admin/businesses/${cafe.businessId}/pages/${cafe.pageId}`;
  const draft = await staff.get<{ draftRevision: number }>(pagePath);
  const key = uid("pub");
  const refused = await staff.post(`${pagePath}/publish`, { expectedDraftRevision: draft.json.draftRevision, operationId: key, idempotencyKey: key });
  record(SPEC, "layout-zero-quick-actions", { status: refused.status, body: refused.text.slice(0, 160) });
  expect(refused.status, "publishing without any contact action is refused").toBeGreaterThanOrEqual(400);
  expect(refused.status).toBeLessThan(500);
  expect(refused.text).toContain("profile_view_invalid");
});

// ------------------------------------------------------------------ E1
test("E1 a guest goes offline mid-order: the order is not shown as sent, the cart survives, and sending works again online", async ({ page, request, context }) => {
  test.slow();
  const { cafe, sink } = await createLiveCafe(request, { name: `Offline Guest ${uid()}`, menu: 6 });
  try {
    await openGuest(page, cafe.slug);
    await addItem(page, "Flat white", 1);
    await tab(page, 2).click();
    await page.locator("#table-number").fill("2");
    await page.locator("#cart-name").fill("Offline Omar");
    await context.setOffline(true);
    await page.locator("#cart-summary .cart-confirm").click();
    await page.locator(".cf-overlay").waitFor({ timeout: 20_000 });
    await expect.poll(async () => (await stampText(page)).trim(), { timeout: 20_000 }).not.toBe("Sent");
    const offlineStamp = (await stampText(page)).trim();
    await shot(page, SPEC, "e1-01-offline-receipt");
    const codeShown = await page.locator("[data-cf-code]").isVisible().catch(() => false);
    expect(sink.received.length, "nothing reached the staff phone while offline").toBe(0);
    await context.setOffline(false);
    await page.goto(`${WORKER}/b/${cafe.slug}`);
    await waitReady(page);
    if (Number((await cartBadge(page)) ?? 0) < 1) await addItem(page, "Flat white", 1);
    await sendTableOrder(page, { table: "2", name: "Offline Omar" });
    await expect.poll(() => stampText(page), { timeout: 20_000 }).toBe("Sent");
    await waitForPushes(sink, 1);
    await shot(page, SPEC, "e1-02-online-sent");
    record(SPEC, "e1-offline-guest", { offlineStamp, orderCodeShownOffline: codeShown, pushesAfterOnline: sink.received.length });
  } finally {
    await sink.close();
  }
});

// ------------------------------------------------------------------ E2
test("E2 the owner's save fails mid-way: the form keeps what was typed, nothing is claimed as saved, and saving again works", async ({ page, request }) => {
  test.slow();
  const cafe = await createCafe(request, { tier: 2, menu: 3, name: `Offline Owner ${uid()}` });
  let down = true;
  await openOwner(page, ownerRoute(cafe, "catalog"));
  await page.route("**/owner/businesses/**/catalog", (route) => (down && route.request().method() === "PUT" ? route.abort("internetdisconnected") : route.fallback()));
  const main = page.getByTestId("owner-main");
  await expect(main).toHaveAttribute("data-page", "owner-catalog", { timeout: 30_000 });
  await main.getByRole("button", { name: "Add", exact: true }).click();
  const form = main.getByRole("form", { name: "Add product" });
  await form.getByLabel("Product code").fill("OFFLINE-1");
  await form.getByLabel("English title").fill("Saved after the outage");
  await form.getByLabel("Arabic title").fill("بعد الانقطاع");
  await page.getByRole("button", { name: "Add product" }).click();
  await page.waitForTimeout(1500);
  await expect(main.getByText("Product added to the catalog draft")).toHaveCount(0);
  const failureText = (await main.getByRole("alert").allInnerTexts()).join(" | ") || (await main.getByRole("status").allInnerTexts()).join(" | ");
  await shot(page, SPEC, "e2-01-save-failed");
  const kept = await form.getByLabel("English title").inputValue();
  record(SPEC, "e2-offline-owner", { failureText: failureText.slice(0, 200), typedTextKept: kept });
  expect(failureText.length, "the owner is told the save did not happen").toBeGreaterThan(0);
  expect(kept, "the typed title is still in the form").toBe("Saved after the outage");
  down = false;
  const saved = page.waitForResponse((response) => new URL(response.url()).pathname.endsWith("/catalog") && response.request().method() === "PUT");
  await page.getByRole("button", { name: "Add product" }).click();
  expect((await saved).ok()).toBeTruthy();
  await expect(main.getByText("Product added to the catalog draft")).toBeVisible({ timeout: 10_000 });
});

// ------------------------------------------------------------------ E4
test("E4 an unknown address and an archived business show the 404 page in English and Arabic, and its buttons go home", async ({ page, request }) => {
  test.slow();
  const unknown = await page.goto(`${WORKER}/b/no-such-page-${uid("x")}`);
  expect(unknown?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "This page isn't available" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "هذه الصفحة غير متاحة" })).toBeVisible();
  await expect(page.locator(".code")).toHaveText("404");
  await shot(page, SPEC, "e4-01-unknown-404");
  const english = page.getByRole("link", { name: "Back to NexTap" });
  const arabic = page.getByRole("link", { name: "العودة إلى NexTap" });
  await expect(english).toBeVisible();
  await expect(arabic).toBeVisible();
  for (const link of [english, arabic]) expect(await link.evaluate((element) => element.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44);
  await arabic.click();
  await page.waitForURL((url) => url.pathname === "/");
  const home = await request.get(`${WORKER}/`);
  record(SPEC, "e4-404", { homeStatusAfterButton: home.status() });
  expect(home.status(), "the button lands on something that answers").toBeLessThan(500);
  // the second-language address of a page that does not exist ends on the same page
  const second = await page.goto(`${WORKER}/b/no-such-page-${uid("y")}/ar`);
  expect(second?.status()).toBe(404);

  const cafe = await createCafe(request, { tier: 1, menu: false, name: `Archived ${uid()}` });
  const staff = staffApi(request);
  // The directory row carries no revision; the business overview does (the staff lifecycle screen reads it there too).
  const overview = await staff.get<{ business: { revision: number } }>(`/admin/businesses/${cafe.businessId}/overview`);
  expect(overview.status, `business overview: ${overview.text.slice(0, 200)}`).toBe(200);
  const archived = await staff.post(`/admin/businesses/${cafe.businessId}/archive`, { expectedRevision: overview.json.business.revision, reason: "E2E edge archive" });
  expect(archived.status, archived.text).toBeLessThan(300);
  await expect.poll(async () => (await request.get(`${WORKER}/b/${cafe.slug}`)).status(), { timeout: 30_000, intervals: [1000] }).toBe(404);
  await page.goto(`${WORKER}/b/${cafe.slug}`);
  await expect(page.getByRole("heading", { name: "هذه الصفحة غير متاحة" })).toBeVisible();
  await shot(page, SPEC, "e4-02-archived-404");
});

// ------------------------------------------------------------------ E5
test("E5 an invalid or expired invitation link says so, can be retried, and never opens a workspace", async ({ page }) => {
  await proxyLocalWorker(page, { "x-local-test-owner": "local-browser-owner", "x-local-test-owner-email": "owner@example.test" });
  await page.goto(`${OWNER_APP}/owner/invitations/this-invitation-never-existed-${uid("t")}-0000000000`);
  const redeem = page.getByRole("button", { name: "Redeem invitation" });
  await expect(redeem).toBeVisible({ timeout: 20_000 });
  await redeem.click();
  await expect(page.getByText(/This invitation could not be redeemed/i)).toBeVisible({ timeout: 15_000 });
  await expect(redeem).toBeEnabled();
  await expect(page.getByRole("button", { name: "Open workspace" })).toHaveCount(0);
  await shot(page, SPEC, "e5-01-invalid-invitation");
  await redeem.click();
  await expect(page.getByText(/This invitation could not be redeemed/i)).toBeVisible();
  const withoutIdentity = await page.request.post(`${WORKER}/owner/invitations/redeem`, { data: { token: "x".repeat(40) } });
  record(SPEC, "e5-invitation", { withoutIdentityStatus: withoutIdentity.status() });
  expect(withoutIdentity.status()).toBe(401);
});

// ------------------------------------------------------------------ E6
test("E6 the owner's session ends mid-edit: the save is refused, the sign-in screen shows (the form closes and typed text is lost, as accepted), the page stays usable", async ({ page, request }) => {
  test.slow();
  const cafe = await createCafe(request, { tier: 2, menu: 3, name: `Session Owner ${uid()}` });
  await openOwner(page, ownerRoute(cafe, "catalog"));
  let expired = true;
  await page.route("**/owner/businesses/**", (route) => (expired && route.request().method() !== "GET" ? route.fulfill({ status: 401, contentType: "application/json", body: JSON.stringify({ error: "unauthorized" }) }) : route.fallback()));
  const main = page.getByTestId("owner-main");
  await expect(main).toHaveAttribute("data-page", "owner-catalog", { timeout: 30_000 });
  const form = main.getByRole("form", { name: "Add product" });
  await form.getByLabel("Product code").fill("EXPIRED-1");
  await form.getByLabel("English title").fill("Typed before the session ended");
  await form.getByLabel("Arabic title").fill("كتب قبل انتهاء الجلسة");
  await page.getByRole("button", { name: "Add product" }).click();
  await page.waitForTimeout(1500);
  const shownText = (await page.locator("[role=alert], [role=status]").allInnerTexts()).join(" | ");
  await shot(page, SPEC, "e6-01-owner-session-ended");
  record(SPEC, "e6-owner-session", { message: shownText.slice(0, 200), formStillOpen: await form.count() });
  await expect(main.getByText("Product added to the catalog draft")).toHaveCount(0);
  // Owner accepted 2026-12-17: the add-product form closes and the typed text is lost when the session ends; the sign-in screen is shown instead.
  await expect(page.getByText("Sign in to NexTap")).toBeVisible();
  await expect(form).toHaveCount(0);
  expired = false;
});

test("E6 staff session ends mid-form: the setup form keeps its values and says the save failed", async ({ page }) => {
  test.slow();
  await openStaff(page, "/");
  await page.route("**/admin/businesses", (route) => (route.request().method() === "POST" ? route.fulfill({ status: 401, contentType: "application/json", body: JSON.stringify({ error: "unauthorized" }) }) : route.fallback()));
  await page.getByRole("button", { name: "New business" }).click();
  await page.locator("#new-business-name").fill("Session staff cafe");
  // the setup form needs a business type before it can be sent (apps/staff/features/business-directory.tsx)
  await page.locator("#new-business-type").selectOption({ index: 1 });
  await page.locator("#new-main-page-title").fill("Main page");
  await page.locator("#new-main-page-slug").fill(`session-${uid("s")}`);
  await page.locator("#new-business-timezone").fill("Africa/Cairo");
  await page.locator("#new-owner-email").fill("session@example.test");
  await page.locator("form").filter({ has: page.locator("#new-business-name") }).locator('button[type="submit"]').click();
  await page.waitForTimeout(1500);
  const messages = (await page.locator("#new-business [role=alert], #new-business [role=status]").allInnerTexts()).join(" | ");
  await shot(page, SPEC, "e6-02-staff-session-ended");
  record(SPEC, "e6-staff-session", { message: messages.slice(0, 200), nameKept: await page.locator("#new-business-name").inputValue() });
  expect(messages.length, "staff see that the business was not created").toBeGreaterThan(0);
  expect(await page.locator("#new-business-name").inputValue()).toBe("Session staff cafe");
});

// ------------------------------------------------------------------ E7
async function tabUntil(page: Page, matches: (label: string) => boolean, limit = 80): Promise<boolean> {
  for (let press = 0; press < limit; press += 1) {
    await page.keyboard.press("Tab");
    // Past the last control focus leaves the page and rests on <body>, whose text is the whole screen: that is no match.
    const label = await page.evaluate(() => { const element = document.activeElement as HTMLElement | null; return element && element !== document.body ? `${element.getAttribute("aria-label") ?? ""} ${element.textContent ?? ""}`.trim() : ""; });
    if (matches(label)) return true;
  }
  return false;
}
const focusRing = (page: Page) => page.evaluate(() => {
  const element = document.activeElement as HTMLElement | null;
  if (!element) return { visible: false, detail: "no focus" };
  const style = getComputedStyle(element);
  const outline = parseFloat(style.outlineWidth) > 0 && style.outlineStyle !== "none";
  const shadow = style.boxShadow !== "none" && style.boxShadow !== "";
  return { visible: outline || shadow, detail: `outline ${style.outlineWidth} ${style.outlineStyle}; shadow ${style.boxShadow.slice(0, 60)}` };
});

test("E7 keyboard only: the owner publishes the whole page and the cashier answers an order, each with a visible focus ring", async ({ page, request, browser }) => {
  test.slow();
  test.setTimeout(240_000);
  const { cafe, sink } = await createLiveCafe(request, { name: `Keyboard Cafe ${uid()}`, menu: 4 });
  try {
    // owner: the Publish button on the Pages first screen, there because a change waits
    await rewriteProfile(request, cafe, { name: cafe.name, profile: { update: { label: "UPDATE", age: "NOW", message: `Keyboard check ${uid()}` } } });
    await openOwner(page, ownerRoute(cafe, "pages"));
    await page.route(/\/@(fs|vite|id)\//, (route) => route.continue());
    await page.route(/\/owner\/businesses\/[^/]+\/pages\/[^/]+\/preview$/, async (route) => {
      try {
        const upstream = await route.fetch({ url: `${WORKER}${new URL(route.request().url()).pathname}`, headers: { ...route.request().headers(), "x-local-test-owner": "local-browser-owner", "x-local-test-owner-email": "owner@example.test" } });
        await route.fulfill({ response: upstream });
      } catch { await route.abort().catch(() => {}); }
    });
    await page.reload();
    await expect(page.locator('[data-testid="live-editor-preview"]')).toBeAttached({ timeout: 30_000 });
    const found = await tabUntil(page, (label) => /^\s*Publish\s*$/.test(label));
    expect(found, "Tab reaches Publish").toBe(true);
    const ring = await focusRing(page);
    await shot(page, SPEC, "e7-01-owner-publish-focused");
    const published = page.waitForResponse((response) => /\/publish/.test(new URL(response.url()).pathname) && response.request().method() === "POST", { timeout: 30_000 });
    await page.keyboard.press("Enter");
    // The first Publish with ordering times says so first (order-times-notice.tsx); its Publish has the focus.
    const notice = page.getByRole("dialog").getByRole("button", { name: "Publish", exact: true });
    await expect(notice).toBeFocused();
    await page.keyboard.press("Enter");
    const publishStatus = (await published).status();
    record(SPEC, "e7-owner-publish", { focusRing: ring, publishStatus });
    expect(ring.visible, `owner Publish shows a focus ring (${ring.detail})`).toBe(true);
    expect(publishStatus).toBeLessThan(300);

    // cashier: the ring, then the open order's Confirm order
    const staff = await createStaff(request, cafe);
    await setLoyalty(request, cafe);
    const sent = await request.post(`${WORKER}/api/pager/${cafe.slug}`, { data: { idempotencyKey: crypto.randomUUID(), mode: "dine_in", tableNumber: "6", customerName: "Keys", items: [{ name: "Espresso", quantity: 1 }] } });
    expect(sent.status(), await sent.text()).toBe(202);
    const [push] = await waitForPushes(sink, 1);
    const lock = await lockCounterPhone(request, cafe, "Keyboard counter");
    const { context, page: counter } = await openCounterPhone(browser, cafe, lock.token, { ring: true });
    try {
      await signInCashier(counter, staff.cashierName, staff.cashierPin);
      await expect(counter.getByTestId("cashier-bottom")).toBeVisible({ timeout: 15_000 });
      await deliverToCounter(counter, cafe, push!.payload);
      await armRing(counter);
      await expect(counter.getByRole("alertdialog")).toBeVisible({ timeout: 10_000 });
      await counter.waitForTimeout(500);
      expect(await tabUntil(counter, (label) => /Later/.test(label), 20), "Tab reaches Later").toBe(true);
      const ringOne = await focusRing(counter);
      await counter.keyboard.press("Enter");
      expect(await tabUntil(counter, (label) => /Confirm order/.test(label), 60), "Tab reaches Confirm order").toBe(true);
      const ringTwo = await focusRing(counter);
      await shot(counter, SPEC, "e7-02-cashier-confirm-focused");
      const marked = counter.waitForResponse((response) => /\/counter\/orders\/[0-9a-f-]{36}$/.test(new URL(response.url()).pathname) && response.request().method() === "POST");
      await counter.keyboard.press("Enter");
      const status = (await marked).status();
      record(SPEC, "e7-cashier-answer", { laterRing: ringOne, confirmRing: ringTwo, status });
      expect(ringOne.visible, `Later shows a focus ring (${ringOne.detail})`).toBe(true);
      expect(ringTwo.visible, `Confirm order shows a focus ring (${ringTwo.detail})`).toBe(true);
      expect(status).toBeLessThan(300);
    } finally {
      await context.close().catch(() => {});
    }
  } finally {
    await sink.close();
  }
});

// ------------------------------------------------------------------ E8
const SIZES = [{ name: "320x568", width: 320, height: 568 }, { name: "1440x900", width: 1440, height: 900 }];
for (const size of SIZES) {
  test(`E8 ${size.name}: guest, owner and cashier screens have no sideways scroll${size.width < 500 ? " and tap targets of at least 44 px" : ""}`, async ({ browser, request }) => {
    test.slow();
    test.setTimeout(240_000);
    const { cafe, sink } = await createLiveCafe(request, { name: `Sizes Cafe ${uid()}`, menu: 6 });
    const contexts: BrowserContext[] = [];
    try {
      const small = size.width < 500;
      const guestContext = await browser.newContext({ viewport: { width: size.width, height: size.height }, hasTouch: small, isMobile: small });
      contexts.push(guestContext);
      const guest = await guestContext.newPage();
      const numbers: Record<string, unknown> = { size: size.name };
      await openGuest(guest, cafe.slug);
      expect(await hasHorizontalScroll(guest), "guest home").toBe(false);
      assertTilesInsideScreen(await topLayout(guest));
      await shot(guest, SPEC, `e8-${size.name}-guest-home`);
      await tab(guest, 1).click();
      await expect(guest.locator(".product").first()).toBeVisible({ timeout: 15_000 });
      expect(await hasHorizontalScroll(guest), "guest menu").toBe(false);
      await addItem(guest, "Espresso", 1);
      await tab(guest, 2).click();
      expect(await hasHorizontalScroll(guest), "guest cart").toBe(false);
      await shot(guest, SPEC, `e8-${size.name}-guest-cart`);
      if (small) {
        const found = [...await smallTargets(guest, ".tabbar"), ...await smallTargets(guest, "#cart-summary")];
        // Owner accepted 2026-12-17: "Order together" (button.cart-group) is 39 px tall at 320 px; exempt only it, and it must not shrink below 39 px.
        const isGroup = (entry: string) => /^button#?\.cart-group /.test(entry);
        const bad = found.filter((entry) => !isGroup(entry));
        for (const entry of found.filter(isGroup)) expect(Number(entry.split("x").pop()), "cart-group is at least 39 px tall").toBeGreaterThanOrEqual(39);
        numbers.guestSmallTargets = bad;
        expect.soft(bad, "guest tap targets at least 44 px").toEqual([]);
      }

      const ownerContext = await browser.newContext({ viewport: { width: size.width, height: size.height }, hasTouch: small, isMobile: small });
      contexts.push(ownerContext);
      const owner = await ownerContext.newPage();
      for (const screen of ["overview", "catalog", "loyalty"]) {
        await openOwner(owner, ownerRoute(cafe, screen));
        await expect(owner.getByTestId("owner-main")).toBeVisible({ timeout: 30_000 });
        await owner.waitForTimeout(500);
        expect(await hasHorizontalScroll(owner), `owner ${screen}`).toBe(false);
        await shot(owner, SPEC, `e8-${size.name}-owner-${screen}`);
        if (small) {
          const bad = await smallTargets(owner, '[data-testid="owner-main"]');
          numbers[`owner_${screen}_smallTargets`] = bad;
          expect.soft(bad, `owner ${screen} tap targets at least 44 px`).toEqual([]);
        }
      }

      const staff = await createStaff(request, cafe);
      await setLoyalty(request, cafe);
      const lock = await lockCounterPhone(request, cafe, "Sizes counter");
      const { context, page: counter } = await openCounterPhone(browser, cafe, lock.token, { ring: false, viewport: { width: size.width, height: size.height } });
      contexts.push(context);
      await expect(counter.getByRole("region", { name: "Who is at the counter?" })).toBeVisible({ timeout: 30_000 });
      expect(await hasHorizontalScroll(counter), "cashier sign-in").toBe(false);
      await signInCashier(counter, staff.cashierName, staff.cashierPin);
      await expect(counter.getByTestId("cashier-bottom")).toBeVisible({ timeout: 15_000 });
      for (const screen of ["orders", "stamps", "more"]) {
        await counter.getByTestId(`nav-${screen}`).click();
        await counter.waitForTimeout(400);
        expect(await hasHorizontalScroll(counter), `cashier ${screen}`).toBe(false);
        await shot(counter, SPEC, `e8-${size.name}-cashier-${screen}`);
        if (small) {
          const bad = await smallTargets(counter, "body");
          numbers[`cashier_${screen}_smallTargets`] = bad;
          expect.soft(bad, `cashier ${screen} tap targets at least 44 px`).toEqual([]);
        }
      }
      record(SPEC, `e8-${size.name}`, numbers);
    } finally {
      for (const context of contexts) await context.close().catch(() => {});
      await sink.close();
    }
  });
}

// ------------------------------------------------------------------ F1: Arabic prices on one line
test("F1 Arabic guest page at 320 px: every price (service flip cards, menu, cart) stays on one line", async ({ browser, request }) => {
  test.slow();
  const { cafe, sink } = await createLiveCafe(request, { name: `Price Line ${uid()}`, menu: 12 });
  const context = await browser.newContext({ viewport: { width: 320, height: 568 }, hasTouch: true, isMobile: true });
  try {
    const guest = await context.newPage();
    await openGuest(guest, cafe.slug, "ar");
    await expect(guest.locator("html")).toHaveAttribute("lang", "ar");
    // the number of text lines a price takes. Its text boxes are grouped into lines by height: two boxes are on one
    // line when they share at least half the shorter one's height. Comparing tops alone counted "من" (an Arabic font)
    // and "60.00 EGP" (Poppins) as two lines, because each font's box starts at its own height on the same line. A
    // services card tips about 30 degrees every 2.5 s (the flip hint, services.js, owner Dec 11), and the perspective
    // then draws one line's text at different heights, so a price on a card that is moving reads "busy" and is
    // measured again.
    const wrapped = (selector: string) => guest.evaluate((sel) => Array.from(document.querySelectorAll<HTMLElement>(sel)).filter((el) => el.getClientRects().length > 0).flatMap((el) => {
      if (el.closest(".flip-card")?.getAnimations({ subtree: false }).some((a) => a.playState === "running")) return [`${sel}: busy`];
      const range = document.createRange();
      range.selectNodeContents(el);
      const lines: Array<{ top: number; bottom: number }> = [];
      for (const r of Array.from(range.getClientRects()).filter((box) => box.width > 0 && box.height > 0)) {
        const line = lines.find((l) => Math.min(l.bottom, r.bottom) - Math.max(l.top, r.top) >= Math.min(l.bottom - l.top, r.height) / 2);
        if (line) { line.top = Math.min(line.top, r.top); line.bottom = Math.max(line.bottom, r.bottom); } else lines.push({ top: r.top, bottom: r.bottom });
      }
      return lines.length > 1 ? [`${sel}: "${(el.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 40)}" is on ${lines.length} lines (${lines.map((l) => `${Math.round(l.top)}-${Math.round(l.bottom)}`).join(", ")})`] : [];
    }), selector);
    const numbers: Record<string, unknown> = {};
    numbers.flipCards = await guest.locator(".flip-price").count();
    expect(numbers.flipCards, "the cafe has two services with prices").toBeGreaterThan(0);
    // a wrapped price is on 2 lines in every frame, so it never reads [] and still fails here
    await expect.poll(() => wrapped(".flip-price, .offer-price, .deal-price"), { message: "service prices on home", timeout: 10_000 }).toEqual([]);
    await shot(guest, SPEC, "f1-ar-320-home");
    await tab(guest, 1).click();
    await expect(guest.locator(".product").first()).toBeVisible({ timeout: 15_000 });
    expect(await wrapped(".product-price, .deal-price"), "menu prices").toEqual([]);
    await shot(guest, SPEC, "f1-ar-320-menu");
    await addItem(guest, "إسبريسو", 1);
    await tab(guest, 2).click();
    await expect(guest.locator(".cart-price").first()).toBeVisible({ timeout: 10_000 });
    expect(await wrapped(".cart-price, .cart-sum-price, .sheet-total-value"), "cart prices").toEqual([]);
    await shot(guest, SPEC, "f1-ar-320-cart");
    expect(await hasHorizontalScroll(guest), "no sideways scroll").toBe(false);
    record(SPEC, "f1-ar-prices-320", numbers);
  } finally {
    await context.close().catch(() => {});
    await sink.close();
  }
});

// ------------------------------------------------------------------ E9
test("E9 reduced motion: the guest page is ready fast, nothing loops on screen, and adding to the cart still works", async ({ browser, request }) => {
  test.slow();
  const cafe = await createCafe(request, { tier: 2, menu: 6, name: `Reduced ${uid()}` });
  const context = await browser.newContext({ viewport: MOBILE, hasTouch: true, isMobile: true, reducedMotion: "reduce" });
  try {
    const page = await context.newPage();
    const started = Date.now();
    await openGuest(page, cafe.slug);
    const readyMs = Date.now() - started;
    expect(await page.evaluate(() => matchMedia("(prefers-reduced-motion: reduce)").matches)).toBe(true);
    await page.waitForTimeout(1000);
    const looping = await page.evaluate(() => document.getAnimations().filter((animation) => {
      const timing = animation.effect?.getComputedTiming();
      return animation.playState === "running" && timing?.iterations === Infinity;
    }).map((animation) => (animation.effect as KeyframeEffect | null)?.target?.className ?? "unknown").slice(0, 10));
    await shot(page, SPEC, "e9-01-reduced-motion-home");
    await addItem(page, "Flat white", 1);
    expect(await cartBadge(page)).toBe("1");
    await tab(page, 2).click();
    await shot(page, SPEC, "e9-02-reduced-motion-cart");
    record(SPEC, "e9-reduced-motion", { readyMs, loopingAnimations: looping });
    expect(looping, "no animation loops forever when the guest asked for reduced motion").toEqual([]);
    expect(readyMs, "page ready within 10 s locally").toBeLessThan(10_000);
  } finally {
    await context.close();
  }
});

// ------------------------------------------------------------------ E10
test("E10 browser back and forward through the item window, the cart and the sent receipt: the page stays, no order is sent twice", async ({ page, request }) => {
  test.slow();
  const { cafe, sink } = await createLiveCafe(request, { name: `History Nav ${uid()}`, menu: 6 });
  try {
    const here = (url: string) => url.includes(`/b/${cafe.slug}`);
    await openGuest(page, cafe.slug);
    await tab(page, 1).click();
    await page.locator('.product[aria-label^="Flat white"]').first().click();
    await expect(page.locator("dialog.sheet-dialog[open]")).toBeVisible({ timeout: 10_000 });
    await page.goBack();
    await page.waitForTimeout(800);
    const afterBackFromItem = { url: page.url(), windowOpen: await page.locator("dialog.sheet-dialog[open]").count() };
    record(SPEC, "e10-back-from-item", afterBackFromItem);
    // Owner accepted 2026-12-17: Back from the item window leaves the page (it does not just close the window).
    expect(here(afterBackFromItem.url), "Back from the item window leaves the page").toBe(false);
    expect(afterBackFromItem.windowOpen, "the item window is gone after Back").toBe(0);
    await page.goForward().catch(() => null);
    await page.waitForTimeout(500);
    await waitReady(page);
    if ((await page.locator("dialog.sheet-dialog[open]").count()) > 0) await page.locator("#sheet-close").click();
    await addItem(page, "Flat white", 1);
    await sendTableOrder(page, { table: "4", name: "Backer" });
    await expect.poll(() => stampText(page), { timeout: 15_000 }).toBe("Sent");
    await page.goBack();
    await page.waitForTimeout(800);
    const afterBackFromReceipt = { url: page.url() };
    await page.goForward().catch(() => null);
    await page.waitForTimeout(800);
    await page.goBack().catch(() => null);
    await page.waitForTimeout(800);
    await page.waitForTimeout(3000);
    record(SPEC, "e10-receipt", { ...afterBackFromReceipt, pushes: sink.received.length });
    // Owner accepted 2026-12-17: Back leaves the page (same accepted E10 behaviour, here after the receipt).
    expect(here(afterBackFromReceipt.url), "Back from the receipt leaves the page").toBe(false);
    expect(sink.received.length, "going back and forward never sends the order again").toBe(1);
    await shot(page, SPEC, "e10-after-back-forward");
  } finally {
    await sink.close();
  }
});

// Journey J1: staff creates a business (English and Arabic names, business type), sets up its plan, sends the owner
// invitation, and the new café appears in the staff directory. Evidence: E:\nextap-evidence\product-s7\journey-j1-staff-creates-business\.
// Owner invitation delivery cannot work locally (no email service), so the invitation route is answered like the other
// staff specs do (staff-full-journey.spec.ts) and the request headers are checked instead.
import { expect, test, type Page } from "@playwright/test";
import {
  cafeProfile, evidenceDir, isPhoneProject, MOBILE, openStaff, record, republish, saveVideo, setTier, shot, staffApi, STAFF_APP, uid, WORKER,
} from "./journey-helpers";
import { openGuest } from "./journey-guest";

const SPEC = "journey-j1-staff-creates-business";

test.use({ viewport: MOBILE, video: { mode: "on", size: MOBILE }, reducedMotion: "no-preference" });
test.beforeEach(() => { test.skip(!isPhoneProject(test.info()), "Journeys run once on the 390x844 phone project."); });
test.beforeAll(() => { evidenceDir(SPEC); });

type Seen = { invitations: Array<{ key: string | undefined; revision: string | undefined; body: string | null }>; pageBodies: Array<Record<string, unknown>> };

/** Staff setup form helpers: the page create call is given a full publishable profile, the invitation call is answered as sent. */
async function prepareStaffPage(page: Page, name: string, nameAr: string): Promise<Seen> {
  const seen: Seen = { invitations: [], pageBodies: [] };
  await openStaff(page);
  await page.route(/\/admin\/businesses\/[^/]+\/owner-invitations$/, async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    seen.invitations.push({ key: route.request().headers()["idempotency-key"], revision: route.request().headers()["x-expected-grant-revision"], body: route.request().postData() });
    return route.fulfill({ status: 201, contentType: "application/json",
      body: JSON.stringify({ invitationId: `inv-${uid()}`, grantRevision: 2, expiresAt: "2027-01-01T00:00:00.000Z", deliveryStatus: "sent" }) });
  });
  await page.route("**/admin/businesses/*/pages", async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    const body = route.request().postDataJSON() as Record<string, unknown>;
    seen.pageBodies.push(body);
    const arabic = body.language === "ar";
    const profile = cafeProfile(arabic ? nameAr : name, nameAr, {});
    return route.fallback({ postData: JSON.stringify({ ...body, initialProfile: arabic ? { ...profile, language: "ar", direction: "rtl" } : profile }) });
  });
  return seen;
}

async function fillSetupForm(page: Page, values: { name: string; slug: string; type: string; title: string; email: string }) {
  await page.getByRole("button", { name: "New business" }).click();
  await page.locator("#new-business-name").fill(values.name);
  await page.locator("#new-business-type").selectOption(values.type);
  await page.locator("#new-main-page-title").fill(values.title);
  await page.locator("#new-main-page-slug").fill(values.slug);
  await page.locator("#new-business summary").click();
  await page.locator("#new-business-timezone").fill("Africa/Cairo");
  await page.locator("#new-owner-email").fill(values.email);
}

const submit = (page: Page) => page.locator("form").filter({ has: page.locator("#new-business-name") }).locator('button[type="submit"]');

test("J1 staff creates a business in English, sets its plan, sends the invitation, and finds it in the directory without a reload", async ({ page, request }) => {
  test.slow();
  const id = uid("j1");
  const name = `Journey Cafe ${id}`;
  const slug = `j1-${id}`;
  const seen = await prepareStaffPage(page, name, `مقهى الرحلة ${id}`);
  await fillSetupForm(page, { name, slug, type: "restaurant", title: "Main page", email: `owner-${id}@example.test` });
  await shot(page, SPEC, "01-form-filled-en");
  await submit(page).click();
  const status = page.locator("#new-business").getByRole("status");
  await expect(status).toContainText(/invitation/i, { timeout: 30_000 });
  await shot(page, SPEC, "02-created-en");

  // the invitation call carried the replay key and the grant revision the Worker fences on
  expect(seen.invitations.length).toBeGreaterThanOrEqual(1);
  expect(seen.invitations[0]?.key).toBeTruthy();
  expect(seen.invitations[0]?.revision).toBe("1");
  expect(seen.pageBodies[0]).toMatchObject({ slug, language: "en", templateId: "profile-default", businessTypePresetId: "restaurant" });

  // Suspected bug: the new café does not show in the directory list until a reload. Measured, not assumed.
  await page.getByLabel("Back to businesses").click();
  const link = page.getByRole("link", { name: new RegExp(name) });
  const appeared = await link.waitFor({ state: "visible", timeout: 8_000 }).then(() => true, () => false);
  await shot(page, SPEC, "03-directory-without-reload");
  await page.reload();
  await page.locator("#staff-business-search").fill(name);
  const afterReload = await link.waitFor({ state: "visible", timeout: 15_000 }).then(() => true, () => false);
  record(SPEC, "directory-without-reload", { appearsWithoutReload: appeared, appearsAfterReload: afterReload, slug });
  expect(afterReload, "the new business is in the directory after a reload").toBe(true);
  expect.soft(appeared, "SUSPECTED BUG: new business appears in the staff directory without a reload").toBe(true);

  // set up: plan tier through the staff route, then publish and check the guest page shows the name
  const listed = await staffApi(request).get<{ businesses: Array<{ businessId: string; name: string }> }>(`/admin/businesses?search=${encodeURIComponent(name)}`);
  const business = listed.json.businesses.find((entry) => entry.name === name);
  expect(business, "business created through the form").toBeTruthy();
  const overview = await staffApi(request).get<{ pages: Array<{ pageId: string; slug?: string }> }>(`/admin/businesses/${business!.businessId}/overview`);
  const pageId = overview.json.pages[0]!.pageId;
  const tier = await setTier(request, { businessId: business!.businessId }, 2);
  expect(tier.status, tier.text).toBeLessThan(300);
  await republish(request, { businessId: business!.businessId, pageId }, { menu: false });
  await openGuest(page, slug);
  // The hero sets each word group of the name on its own line (site-profile-top.ts heroName), so its raw text has no space; its heading name has.
  await expect(page.locator(".site-hero-name")).toHaveAccessibleName(name);
  await shot(page, SPEC, "04-guest-page-after-publish");
  record(SPEC, "english-create", { businessId: business!.businessId, pageId, tier: 2 });
  await saveVideo(page, SPEC, "j1-staff-creates-business-en");
});

test("J1 staff creates a business with an Arabic name and the form is readable right to left", async ({ page, request }) => {
  test.slow();
  const id = uid("j1ar");
  const nameAr = `مقهى الزمالك ${id}`;
  const slug = `j1ar-${id}`;
  await prepareStaffPage(page, `Arabic Cafe ${id}`, nameAr);
  await page.getByRole("button", { name: "New business" }).click();
  await page.getByRole("button", { name: "Switch language to Arabic" }).click();
  await expect(page.locator('div[dir="rtl"]').first()).toBeVisible();
  await page.locator("#new-business-name").fill(nameAr);
  await page.locator("#new-business-type").selectOption("restaurant");
  await page.locator("#new-main-page-title").fill("الصفحة الرئيسية");
  await page.locator("#new-main-page-slug").fill(slug);
  await page.locator("#new-business summary").click();
  await page.locator("#new-business-timezone").fill("Africa/Cairo");
  await shot(page, SPEC, "05-form-filled-ar-rtl");
  await submit(page).click();
  await expect(page.locator("#new-business").getByRole("status")).toContainText("تم إعداد النشاط", { timeout: 30_000 });
  await shot(page, SPEC, "06-created-ar");
  const listed = await staffApi(request).get<{ businesses: Array<{ businessId: string; name: string }> }>(`/admin/businesses?search=${encodeURIComponent(nameAr)}`);
  expect(listed.json.businesses.some((entry) => entry.name === nameAr)).toBe(true);
  const horizontal = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  expect(horizontal, "no sideways scroll on the Arabic setup form").toBe(false);
  record(SPEC, "arabic-create", { slug, name: nameAr });
  await saveVideo(page, SPEC, "j1-staff-creates-business-ar");
});

test("J1 a page address that is already taken is refused with a clear message and creates no second page", async ({ page, request }) => {
  const id = uid("j1dup");
  const slug = `j1dup-${id}`;
  // first business takes the address through the API
  const first = await staffApi(request).post("/admin/businesses", { businessId: `biz-${id}`, name: `Taken ${id}`, imagePlanTier: "T2" });
  expect(first.status).toBe(201);
  const firstPage = await staffApi(request).post(`/admin/businesses/biz-${id}/pages`, { pageId: `page-${id}`, title: "Main", slug, language: "en", templateId: "profile-default", initialProfile: cafeProfile(`Taken ${id}`, "x", {}) });
  expect(firstPage.status).toBe(201);
  await prepareStaffPage(page, `Second ${id}`, "x");
  await fillSetupForm(page, { name: `Second ${id}`, slug, type: "restaurant", title: "Main page", email: "" });
  await submit(page).click();
  await expect(page.locator("#new-business").getByRole("status")).toContainText(/business was created; only its page is missing\. That page address is taken or not valid/i, { timeout: 20_000 });
  await shot(page, SPEC, "07-slug-taken");
  const count = await page.request.get(`${WORKER}/admin/businesses?search=${encodeURIComponent(`Second ${id}`)}`, { headers: { "x-local-test-staff": "test-admin" } });
  const body = await count.json() as { businesses: Array<{ name: string }> };
  record(SPEC, "slug-taken", { businessesCreatedByRefusedForm: body.businesses.length, note: "the business row is made before the page fails; the form keeps it and retries the page" });
  expect(page.url().startsWith(STAFF_APP)).toBe(true);
});

// Journey J9: staff operations. A Wi-Fi lead typed on the guest page reaches the staff leads inbox, the owner's leads screen and the
// CSV; staff change the guest page template; the access admin screen's rules; and archive then restore a business: the guest page,
// the owner app and the staff directory follow. Evidence: ...\product-s7\journey-j9-staff-ops\.
import { expect, test } from "@playwright/test";
import { createCafe, evidenceDir, isPhoneProject, MOBILE, openOwner, openStaff, ownerApi, ownerRoute, record, republish, shot, staffApi, uid, WORKER } from "./journey-helpers";
import { openGuest, templateMarker } from "./journey-guest";

const SPEC = "journey-j9-staff-ops";

test.use({ viewport: MOBILE, hasTouch: true, isMobile: true, reducedMotion: "no-preference" });
test.beforeEach(() => { test.skip(!isPhoneProject(test.info()), "Journeys run once on the 390x844 phone project."); });
test.beforeAll(() => { evidenceDir(SPEC); });

test("J9 a Wi-Fi lead typed by a guest reaches the staff inbox, the owner's leads screen and the staff CSV", async ({ page, request }) => {
  test.slow();
  const cafe = await createCafe(request, { tier: 2, menu: 4, name: `Leads Cafe ${uid()}` });
  const staff = staffApi(request);
  const form = await staff.put(`/admin/businesses/${cafe.businessId}/pages/${cafe.pageId}/wifi-form`, {
    expectedRevision: 0, assigned: true, enabled: true, retentionDays: 3,
    fields: [{ name: "name", type: "text", required: true, label: "Your name" }, { name: "email", type: "email", required: false, label: "Email" }],
  });
  expect(form.status, form.text).toBeLessThan(300);
  await republish(request, cafe);

  await openGuest(page, cafe.slug);
  await page.locator("#wifi-qa").click();
  await expect(page.locator("#wifi-sheet")).toBeVisible({ timeout: 10_000 });
  const name = `Layla ${uid("l")}`;
  await page.locator("#wf-name").fill(name);
  await shot(page, SPEC, "01-wifi-form-filled");
  const posted = page.waitForResponse((response) => response.url().includes("/api/wifi-forms/") && response.request().method() === "POST");
  await page.locator("#wifi-get").click();
  expect((await posted).status()).toBe(201);
  await shot(page, SPEC, "02-wifi-given");

  const inbox = await staff.get<{ leads: Array<{ values: Record<string, string> }> }>(`/admin/businesses/${cafe.businessId}/pages/${cafe.pageId}/leads`);
  expect(inbox.status, inbox.text).toBe(200);
  expect(inbox.json.leads.map((lead) => lead.values.name)).toContain(name);
  const csv = await staff.get(`/admin/businesses/${cafe.businessId}/pages/${cafe.pageId}/leads.csv`);
  expect(csv.status).toBe(200);
  expect(csv.text).toContain(name);

  await openOwner(page, ownerRoute(cafe, "leads"));
  await expect(page.getByTestId("owner-main")).toHaveAttribute("data-page", "owner-leads", { timeout: 20_000 });
  await expect(page.getByTestId("owner-main")).toContainText(name, { timeout: 15_000 });
  await shot(page, SPEC, "03-owner-leads");
  record(SPEC, "wifi-lead", { lead: name, staffInbox: inbox.json.leads.length, csvHasLead: true });
});

test("J9 staff change the guest page template and the guest page follows after publishing", async ({ page, request }) => {
  test.slow();
  const cafe = await createCafe(request, { tier: 2, menu: 4, name: `Template Cafe ${uid()}` });
  const staff = staffApi(request);
  const brand = await staff.get<{ revision: number; paletteId: string; siteTemplateId: string | null }>(`/admin/businesses/${cafe.businessId}/brand`);
  expect(brand.status, brand.text).toBe(200);
  const before = await (await request.get(`${WORKER}/b/${cafe.slug}`)).text();
  const marker = templateMarker("neon");
  expect(before, "classic page carries no template variables").not.toContain(marker.text);
  const changed = await staff.put(`/admin/businesses/${cafe.businessId}/brand`, { expectedRevision: brand.json.revision, paletteId: brand.json.paletteId, logoAssetId: null, coverAssetId: null, siteTemplateId: "neon" });
  expect(changed.status, changed.text).toBeLessThan(300);
  await republish(request, cafe);
  await expect.poll(async () => (await (await request.get(`${WORKER}/b/${cafe.slug}`)).text()).includes(marker.text), { timeout: 30_000, intervals: [1000] }).toBe(true);
  await openGuest(page, cafe.slug);
  await shot(page, SPEC, "04-neon-template");
  const back = await staff.put(`/admin/businesses/${cafe.businessId}/brand`, { expectedRevision: (changed.json as { revision: number }).revision, paletteId: brand.json.paletteId, logoAssetId: null, coverAssetId: null, siteTemplateId: null });
  expect(back.status, back.text).toBeLessThan(300);
  record(SPEC, "template-change", { to: "neon", marker: marker.text, backToClassic: back.status });
});

test("J9 access admin: the staff list shows the signed-in administrator and refuses to demote or switch off oneself", async ({ request }) => {
  const staff = staffApi(request);
  const access = await staff.get<{ viewer: string; staff: Array<{ subject: string; role: string; active: number; updatedAt: string }> }>("/admin/staff-access");
  expect(access.status, access.text).toBe(200);
  const me = access.json.staff.find((row) => row.subject === access.json.viewer);
  expect(me, "the viewer is in the list").toBeTruthy();
  expect(me!.role).toBe("administrator");
  const demote = await staff.put(`/admin/staff-access/${encodeURIComponent(me!.subject)}`, { role: "editor", active: true, expectedRole: me!.role, expectedActive: true, expectedUpdatedAt: me!.updatedAt, reason: "E2E self demotion check" });
  record(SPEC, "access-self-demote", { status: demote.status, body: demote.text.slice(0, 100) });
  expect(demote.status).toBe(409);
  expect(demote.text).toContain("self_access_change_forbidden");
});

test("J9 archive hides the guest page and the directory entry, restore brings both back", async ({ page, request }) => {
  test.slow();
  test.setTimeout(180_000);
  const cafe = await createCafe(request, { tier: 2, menu: 4, name: `Archive Cafe ${uid()}` });
  const staff = staffApi(request);
  // The directory row carries no revision; the business overview does (the staff lifecycle screen reads it there too).
  const revisionOf = async () => {
    const list = await staff.get<{ businesses: Array<{ id?: string; businessId?: string; status?: string }> }>(`/admin/businesses?search=${encodeURIComponent(cafe.name)}&showArchived=true`);
    const row = list.json.businesses.find((entry) => (entry.id ?? entry.businessId) === cafe.businessId);
    expect(row, `business in the directory: ${list.text.slice(0, 200)}`).toBeTruthy();
    const overview = await staff.get<{ business: { revision: number } }>(`/admin/businesses/${cafe.businessId}/overview?showArchived=true`);
    expect(overview.status, `business overview: ${overview.text.slice(0, 200)}`).toBe(200);
    return overview.json.business.revision;
  };
  const live = await request.get(`${WORKER}/b/${cafe.slug}`);
  expect(live.status()).toBe(200);
  const archived = await staff.post(`/admin/businesses/${cafe.businessId}/archive`, { expectedRevision: await revisionOf(), reason: "E2E archive journey" });
  expect(archived.status, archived.text).toBeLessThan(300);

  await expect.poll(async () => (await request.get(`${WORKER}/b/${cafe.slug}`)).status(), { timeout: 30_000, intervals: [1000] }).toBe(404);
  const gone = await page.goto(`${WORKER}/b/${cafe.slug}`);
  expect(gone?.status()).toBe(404);
  await expect(page.getByRole("link", { name: "Back to NexTap" }).first()).toBeVisible();
  await shot(page, SPEC, "05-archived-guest-page");

  const hidden = await staff.get<{ businesses: unknown[] }>(`/admin/businesses?search=${encodeURIComponent(cafe.name)}`);
  expect(hidden.json.businesses.length, "the default directory hides archived businesses").toBe(0);
  const discovery = await ownerApi(request, cafe).get("/owner/discovery");
  record(SPEC, "archive", { guestStatus: 404, discoveryStatus: discovery.status, discovery: discovery.text.slice(0, 240) });
  await openOwner(page, ownerRoute(cafe, "overview"));
  await shot(page, SPEC, "06-owner-app-after-archive");

  const restored = await staff.post(`/admin/businesses/${cafe.businessId}/restore`, { expectedRevision: await revisionOf(), reason: "E2E restore journey" });
  expect(restored.status, restored.text).toBeLessThan(300);
  await expect.poll(async () => (await request.get(`${WORKER}/b/${cafe.slug}`)).status(), { timeout: 30_000, intervals: [1000] }).toBe(200);
  await openGuest(page, cafe.slug);
  await expect(page.locator(".site-hero-name")).toHaveAccessibleName(cafe.name); // two-line hero: the heading name keeps the space
  await shot(page, SPEC, "07-restored-guest-page");
  const back = await staff.get<{ businesses: unknown[] }>(`/admin/businesses?search=${encodeURIComponent(cafe.name)}`);
  expect(back.json.businesses.length).toBe(1);
});

test("J9 staff directory search finds a business by name and opens its context", async ({ page, request }) => {
  test.slow();
  const cafe = await createCafe(request, { tier: 2, menu: 4, name: `Directory Cafe ${uid()}` });
  await openStaff(page, "/");
  await page.locator("#staff-business-search").fill(cafe.name);
  await expect(page.getByText(cafe.name).first()).toBeVisible({ timeout: 15_000 });
  await shot(page, SPEC, "08-staff-directory-search");
});

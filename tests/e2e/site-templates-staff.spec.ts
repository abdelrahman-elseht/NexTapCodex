// Staff side of the page template: the "Page template" select (Classic first, 4 groups), the disabled palette control and note, the
// save message with the republish note, republish and the guest page for neon, back to Classic, the owner's pick left alone,
// and the select with the keyboard only. Restores the template it found when it ends. Local staff identity only.
// Run: npx.cmd playwright test -c tests/e2e/playwright.config.ts tests/e2e/site-templates-staff.spec.ts --project=desktop-chromium --workers=1
import { expect, test, type Page } from "@playwright/test";
import { keepRecording } from "./journey-helpers";
import {
  BIZ, GROUP_NAMES, GROUP_ORDER, PAGE, SLUG, STAFF_ORIGIN, WORKER, evidenceDir, expectNoFindings, expectedPrimary, guestFacts, observe,
  ownerPalettes, routeStaffApp, saveJson, templateById, templatesOf,
} from "./site-templates-helpers";

const settingsUrl = `${STAFF_ORIGIN}/business/${BIZ}/settings`;
const REPUBLISH_NOTE = "Guests see the change after the owner's next publish.";
test.setTimeout(300_000);
test.use({ video: "on" });
// eslint-disable-next-line no-empty-pattern
test.beforeEach(({}, info) => { test.skip(info.project.name !== "desktop-chromium", "desktop-chromium only"); });

const select = (page: Page) => page.locator("#business-site-template");
const paletteRadios = (page: Page) => page.locator('input[name="brand-palette"]');

async function openSettings(page: Page) {
  await routeStaffApp(page);
  await page.goto(settingsUrl);
  await expect(select(page)).toBeVisible({ timeout: 60_000 });
  await expect(paletteRadios(page).first(), "palette choices loaded").toBeVisible({ timeout: 30_000 });
}
async function saveBrand(page: Page) {
  const saved = page.waitForResponse((response) => /\/admin\/businesses\/[^/]+\/brand$/.test(new URL(response.url()).pathname) && response.request().method() === "PUT");
  await page.getByRole("button", { name: "Save brand settings" }).click();
  expect((await saved).status(), "brand save status").toBe(200);
  return page.getByRole("status").filter({ hasText: "Brand saved." });
}
/** Publishes the saved draft from the profile factory, then waits until the public page matches `matches`. */
async function republishUntil(page: Page, matches: (html: string) => boolean, why: string) {
  await page.goto(`${STAFF_ORIGIN}/business/${BIZ}/profile?pageId=${PAGE}`);
  await page.getByRole("button", { name: "Publish saved draft" }).click();
  await expect(page.getByText("Customers see the new version now.", { exact: true })).toBeVisible({ timeout: 60_000 });
  await expect.poll(async () => matches(await (await page.request.get(`${WORKER}/b/${SLUG}`)).text()), { timeout: 120_000, intervals: [2000], message: why }).toBe(true);
}

test("staff changes the page template: select order, neon disables the palette, save note, republish shows neon, Classic restores, the owner's pick is untouched", async ({ page }) => {
  const findings = observe(page);
  const shots = evidenceDir("staff-flow");
  await page.setViewportSize({ width: 1440, height: 900 });
  await openSettings(page);
  const initial = await select(page).inputValue();
  const ownerBefore = await ownerPalettes(page);
  try {
    // Select layout: Classic first, then the 4 groups in order, Classic not repeated, names in catalog order.
    const layout = await select(page).evaluate((element) => { const control = element as unknown as { children: ArrayLike<Element> }; return [...Array.from(control.children)].map((child) => child instanceof HTMLOptGroupElement
      ? { group: child.label, options: [...child.children].map((option) => (option as HTMLOptionElement).textContent ?? "") }
      : { option: child.textContent ?? "" }); });
    expect(layout[0], "Classic is the first entry").toEqual({ option: "Classic" });
    expect(layout.slice(1).map((entry) => ("group" in entry ? entry.group : "")), "the 4 groups in order").toEqual(GROUP_ORDER.map((group) => GROUP_NAMES.en[group]));
    for (const group of GROUP_ORDER) {
      const entry = layout.find((item) => "group" in item && item.group === GROUP_NAMES.en[group]);
      expect(entry && "options" in entry ? entry.options : [], `${group} options`).toEqual(templatesOf(group).filter((item) => item.id !== "classic").map((item) => item.nameEn));
    }
    if (ownerBefore.brand.ownerTemplateChosenAt) await expect(page.getByText(/Owner picked on/), "staff see when the owner picked").toBeVisible();
    await page.screenshot({ path: `${shots}/01-select-classic.png` });

    // Neon: palette control disabled, note shown, save message carries the republish note.
    await select(page).selectOption("neon");
    await expect(page.getByText("The template's colours are used")).toBeVisible();
    const radios = await paletteRadios(page).evaluateAll((elements) => elements.map((element) => (element as HTMLInputElement).disabled));
    expect(radios.length, "palette radios on screen").toBeGreaterThan(0);
    expect(radios.every(Boolean), "every palette radio is disabled while a template is selected").toBe(true);
    await page.screenshot({ path: `${shots}/02-neon-selected.png` });
    const saveNote = await saveBrand(page);
    await expect(saveNote).toContainText(REPUBLISH_NOTE);
    await page.screenshot({ path: `${shots}/03-saved-republish-note.png` });

    // Republish: the public page shows neon.
    const neon = expectedPrimary("neon");
    await republishUntil(page, (html) => html.includes(`--primary:${neon.shown}`), "the published page never showed neon");
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${WORKER}/b/${SLUG}`, { waitUntil: "load" });
    await page.waitForTimeout(800);
    const neonFacts = await guestFacts(page, "neon");
    await page.screenshot({ path: `${shots}/04-guest-neon.png`, fullPage: true });
    expect(neonFacts.primary, "guest --primary with neon").toBe(neon.shown);
    expect(neonFacts.headingFamily, "guest heading font with neon").toContain("Poppins");
    if (templateById("neon").touches.caps) expect(neonFacts.headingTransform, "neon capitals").toBe("uppercase");
    if (neonFacts.hasUpdate && typeof templateById("neon").touches.strip === "string") expect(neonFacts.updateBackground, "neon trim line").toContain("gradient");
    expect((await ownerPalettes(page)).brand.ownerTemplateChosenAt, "staff change does not reset the owner's one-time pick").toBe(ownerBefore.brand.ownerTemplateChosenAt);

    // Back to Classic: palette enabled again, guest page looks classic again.
    await page.setViewportSize({ width: 1440, height: 900 });
    await openSettings(page);
    expect(await select(page).inputValue(), "the saved neon choice is shown after a reload").toBe("neon");
    await select(page).selectOption("classic");
    await expect(page.getByText("The template's colours are used")).toHaveCount(0);
    expect(await paletteRadios(page).evaluateAll((elements) => elements.every((element) => !(element as HTMLInputElement).disabled)), "palette radios enabled again with Classic").toBe(true);
    await saveBrand(page);
    await republishUntil(page, (html) => !html.includes(`--primary:${neon.shown}`), "the published page never left neon");
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${WORKER}/b/${SLUG}`, { waitUntil: "load" });
    await page.waitForTimeout(800);
    const classicFacts = await guestFacts(page, "classic");
    await page.screenshot({ path: `${shots}/05-guest-classic-again.png`, fullPage: true });
    expect(classicFacts.primary, "guest --primary back to the classic colour").toBe("#490f24");
    expect(classicFacts.updateBackground === null || !classicFacts.updateBackground.includes("repeating"), "no neon trim line left on .update").toBe(true);
    const ownerAfter = await ownerPalettes(page);
    expect(ownerAfter.brand.ownerTemplateChosenAt, "the owner's pick time is unchanged after both staff changes").toBe(ownerBefore.brand.ownerTemplateChosenAt);
    saveJson("staff-flow", "measures", { initial, ownerBefore: ownerBefore.brand, ownerAfter: ownerAfter.brand, neonFacts, classicFacts, paletteRadiosCount: radios.length });
    expectNoFindings(findings);
  } finally {
    // Leave the business as found (the pick spec may have set a template that staff just overwrote).
    await page.setViewportSize({ width: 1440, height: 900 });
    await openSettings(page);
    if (await select(page).inputValue() !== initial) {
      await select(page).selectOption(initial);
      await saveBrand(page);
    }
  }
  const video = page.video();
  await page.close();
  await keepRecording(video, `${shots}/staff-flow.webm`);
});

test("the Page template select works with the keyboard only and shows a focus ring", async ({ page }) => {
  const findings = observe(page);
  const shots = evidenceDir("staff-keyboard");
  await page.setViewportSize({ width: 1440, height: 900 });
  await openSettings(page);
  await select(page).focus();
  const before = await select(page).inputValue();
  await page.keyboard.press("ArrowDown");
  const afterDown = await select(page).inputValue();
  const ring = await select(page).evaluate((element) => { const style = getComputedStyle(element); return { outlineStyle: style.outlineStyle, outlineWidth: style.outlineWidth, boxShadow: style.boxShadow }; });
  await page.screenshot({ path: `${shots}/after-arrow-down.png` });
  await page.keyboard.press("Home");
  const afterHome = await select(page).inputValue();
  saveJson("staff-keyboard", "measures", { before, afterDown, afterHome, ring });
  expect(afterDown, "ArrowDown moves to the next entry").not.toBe(before);
  expect(afterHome, "Home returns to Classic").toBe("classic");
  expect(ring.boxShadow !== "none" || (ring.outlineStyle !== "none" && parseFloat(ring.outlineWidth) > 0), `visible focus ring on the select (${JSON.stringify(ring)})`).toBe(true);
  expectNoFindings(findings);
});

test("a template id the catalog does not know is refused by the staff brand save (400) and the stored choice is unchanged", async ({ request }) => {
  const staff = { "x-local-test-staff": "test-admin", "content-type": "application/json" };
  const current = await request.get(`${WORKER}/admin/businesses/${BIZ}/brand`, { headers: staff });
  type Brand = { revision: number; paletteId: string; siteTemplateId?: string | null };
  const read = async (response: { json(): Promise<unknown> }) => { const body = await response.json() as { data?: Brand } & Partial<Brand>; return (body.data ?? body) as Brand; };
  const brand = await read(current);
  const bad = await request.put(`${WORKER}/admin/businesses/${BIZ}/brand`, { headers: staff, data: { expectedRevision: brand.revision, paletteId: brand.paletteId, logoAssetId: null, coverAssetId: null, siteTemplateId: "not-a-template" } });
  const after = await read(await request.get(`${WORKER}/admin/businesses/${BIZ}/brand`, { headers: staff }));
  saveJson("staff-unknown-id", "measures", { status: bad.status(), body: (await bad.text()).slice(0, 200), before: brand.siteTemplateId ?? null, after: after.siteTemplateId ?? null });
  expect(bad.status(), "unknown template id on the staff brand save").toBe(400);
  expect(after.siteTemplateId ?? null, "stored template unchanged").toBe(brand.siteTemplateId ?? null);
  expect(after.revision, "revision unchanged by the refused save").toBe(brand.revision);
});

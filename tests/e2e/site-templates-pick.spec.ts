// The owner's one-time template pick, end to end in the owner app, then the published guest page: failed save (network), retry
// with a triple tap (exactly one PUT), view-only state and contact note, reload, second pick through the API (409), a stale
// second tab, publish and the template on the guest page.
// NEEDS A FRESH LOCAL WORKER: the seeded business has one pick to give. Run alone: npx.cmd playwright test -c tests/e2e/playwright.config.ts
// tests/e2e/site-templates-pick.spec.ts --project=desktop-chromium --workers=1. Tests run in order and depend on each other.
import { expect, test, type BrowserContext, type Page, type Request } from "@playwright/test";
import { keepRecording } from "./journey-helpers";
import {
  BIZ, BRIEF_ORDER, SLUG, TEMPLATE_COUNT, WORKER, ownerId, cardSwatch, cardTab, closeDialog, counterOf, dialogOf, editorUrl, evidenceDir, expectFreshBusiness, expectNoFindings,
  expectedPrimary, guestFacts, nextButton, observe, openEditor, openTemplate, ownerPalettes, previewFacts, saveJson, templateById, useButton, waitPreviewLoaded,
  type Finding,
} from "./site-templates-helpers";

const CONTACT_NOTE = "Your template is set. To change it, contact NexTap.";
const PUT_PATH = /\/owner\/businesses\/[^/]+\/site-template$/;
const isPick = (request: Request) => request.method() === "PUT" && PUT_PATH.test(new URL(request.url()).pathname);
test.describe.configure({ mode: "serial" });
test.setTimeout(240_000);
test.use({ video: "on" });

let stale: { context: BrowserContext; page: Page; findings: Finding[] } | undefined;

// eslint-disable-next-line no-empty-pattern
test.beforeEach(({}, info) => { test.skip(info.project.name !== "desktop-chromium", "desktop-chromium only"); });

// A second tab opened before the pick still believes the pick is open; test 3 uses it.
test.beforeAll(async ({ browser }, info) => {
  if (info.project.name !== "desktop-chromium") return;
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce", locale: "en-US" });
  const page = await context.newPage();
  const findings = observe(page);
  await openEditor(page);
  await expectFreshBusiness(page);
  await expect(cardSwatch(page, "classic")).toBeVisible();
  stale = { context, page, findings };
});
test.afterAll(async () => { await stale?.context.close(); });

test("1 owner picks espresso: failed save keeps the pick, a triple tap sends one save, then view-only with the contact note, and it survives a reload", async ({ page }) => {
  const findings = observe(page);
  const shots = evidenceDir("pick-owner-flow");
  await page.setViewportSize({ width: 1440, height: 900 });
  await openEditor(page);
  await expectFreshBusiness(page);

  // Keyed by the request itself: the deliberately aborted first PUT never gets a response, so "the first entry still
  // waiting" would wrongly take the triple tap's 200 and leave the triple tap's own entry at null.
  const puts: Array<{ request: Request; status: number | null }> = [];
  page.on("request", (request) => { if (isPick(request)) puts.push({ request, status: null }); });
  page.on("response", (response) => { const entry = puts.find((item) => item.request === response.request()); if (entry) entry.status = response.status(); });

  await openTemplate(page, "espresso");
  await expect(counterOf(page)).toHaveText(`2 of ${TEMPLATE_COUNT}`);
  await waitPreviewLoaded(page);
  expect((await previewFacts(page)).primary, "espresso colours show in the preview").toBe(expectedPrimary("espresso").shown);
  await page.screenshot({ path: `${shots}/01-espresso-preview.png` });

  // Step: the first save fails on the network. Nothing is saved, the dialog stays on espresso with a clear error.
  let aborts = 1;
  await page.route(PUT_PATH, (route) => {
    if (route.request().method() === "PUT" && aborts > 0) { aborts -= 1; return route.abort("internetdisconnected"); }
    return route.fallback();
  });
  await useButton(page).click();
  const alert = dialogOf(page).getByRole("alert");
  await expect(alert, "an error message in the dialog after the failed save").toBeVisible({ timeout: 15_000 });
  const errorText = (await alert.innerText()).trim();
  expect(errorText.length, "the error text is not empty").toBeGreaterThan(0);
  expect(errorText, "the error text is not a raw 'undefined' or '[object Object]'").not.toMatch(/undefined|\[object/);
  await expect(useButton(page), "the Use button works again so the owner can retry").toBeEnabled();
  await expect(counterOf(page), "the dialog still shows espresso").toHaveText(`2 of ${TEMPLATE_COUNT}`);
  const afterFailure = await ownerPalettes(page);
  expect(afterFailure.canChooseTemplate, "nothing was saved by the failed attempt").toBe(true);
  expect(afterFailure.brand.ownerTemplateChosenAt).toBeNull();
  await page.screenshot({ path: `${shots}/02-failed-save-error.png` });

  // Step: retry online with a real triple tap (three clicks in a row): exactly one PUT reaches the server and succeeds.
  const putsBefore = puts.length;
  await useButton(page).click({ clickCount: 3, delay: 20 });
  await expect(useButton(page), "the Use button is gone once saved").toHaveCount(0, { timeout: 30_000 });
  await page.waitForTimeout(1000);
  const triple = puts.slice(putsBefore);
  expect(triple.map((entry) => entry.status), "PUT requests sent by the triple tap and their answers").toEqual([200]);
  await expect(dialogOf(page).getByRole("alert"), "no error shown after the successful save").toHaveCount(0);
  // Owner brief A: a successful pick closes the dialog (with the morph close motion) and focus returns to the swatch that opened it.
  await expect(dialogOf(page), "the dialog closes after a successful 'Use this template'").toHaveCount(0, { timeout: 10_000 });
  const dialogStillOpen = await dialogOf(page).count();
  await expect(cardSwatch(page, "espresso"), "focus returns to the espresso swatch after the dialog closes").toBeFocused();
  await page.screenshot({ path: `${shots}/03-card-right-after-save.png` });

  // Step: chosen state on the card, view-only browsing, API agrees.
  await expect(page.getByRole("status").filter({ hasText: CONTACT_NOTE }), "contact note on the card").toBeVisible();
  await expect(cardTab(page, "calm"), "espresso's group tab is open").toHaveAttribute("aria-selected", "true");
  await expect(cardSwatch(page, "espresso"), "espresso is marked as the chosen template").toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("heading", { name: "Choose your page template" }), "the choose heading is gone after the pick").toHaveCount(0);
  await page.screenshot({ path: `${shots}/04-card-after-save.png` });
  await openTemplate(page, "ember");
  await waitPreviewLoaded(page);
  await expect(useButton(page), "browsing after the pick is view-only: no Use button").toHaveCount(0);
  await expect(dialogOf(page).getByRole("status").filter({ hasText: CONTACT_NOTE })).toBeVisible();
  await nextButton(page).click();
  await expect(counterOf(page), "arrows still browse after the pick").toHaveText(`${BRIEF_ORDER.indexOf("ember") + 2} of ${TEMPLATE_COUNT}`);
  await page.screenshot({ path: `${shots}/05-view-only-browsing.png` });
  await closeDialog(page);
  const stored = await ownerPalettes(page);
  expect([stored.canChooseTemplate, stored.brand.siteTemplateId, Boolean(stored.brand.ownerTemplateChosenAt)], "stored state after the pick").toEqual([false, "espresso", true]);
  expect(puts.slice(putsBefore).length, "browsing after the pick sent no more saves").toBe(1);

  // Step: reload keeps the chosen state.
  await page.reload();
  await expect(page.locator("[data-template]").first()).toBeVisible({ timeout: 60_000 });
  await expect(page.getByRole("status").filter({ hasText: CONTACT_NOTE }), "contact note after reload").toBeVisible();
  await expect(cardSwatch(page, "espresso"), "espresso still marked after reload").toHaveAttribute("aria-pressed", "true");
  await page.screenshot({ path: `${shots}/06-after-reload.png` });
  saveJson("pick-owner-flow", "measures", { errorTextAfterFailedSave: errorText, putsAfterTripleTap: triple.map((entry) => entry.status), dialogOpenAfterSave: dialogStillOpen, stored });
  expectNoFindings(findings, [/requestfailed: PUT .*site-template/, /console: Failed to load resource/]);
  const video = page.video();
  await page.close();
  await keepRecording(video, `${shots}/owner-pick-flow.webm`);
});

test("2 a second pick through the API answers 409 template_already_chosen and changes nothing", async ({ page }) => {
  const palettes = await ownerPalettes(page);
  expect(palettes.brand.siteTemplateId, "test 1 must have picked espresso first").toBe("espresso");
  const attempt = await page.request.put(`${WORKER}/owner/businesses/${BIZ}/site-template`, { headers: ownerId, data: { expectedRevision: palettes.brand.revision, siteTemplateId: "olive" } });
  const body = await attempt.json() as { error?: string };
  saveJson("pick-api", "second-pick", { status: attempt.status(), body });
  expect(attempt.status(), "second pick status").toBe(409);
  expect(body.error, "second pick error code").toBe("template_already_chosen");
  expect((await ownerPalettes(page)).brand.siteTemplateId, "the stored template is unchanged").toBe("espresso");
});

test("3 a second tab that was open before the pick shows a clear message, does not crash, and ends view-only", async () => {
  const tab = stale!;
  const shots = evidenceDir("pick-stale-tab");
  const statuses: number[] = [];
  tab.page.on("response", (response) => { if (isPick(response.request())) statuses.push(response.status()); });
  await expect(cardSwatch(tab.page, "classic"), "the stale tab is still showing the picker").toBeVisible();
  await openTemplate(tab.page, "olive");
  await expect(useButton(tab.page), "the stale tab still offers the Use button").toBeVisible();
  await useButton(tab.page).click();
  await expect.poll(() => statuses, { timeout: 20_000 }).toEqual([409]);
  const alert = dialogOf(tab.page).getByRole("alert");
  await expect(alert, "a message tells the owner the pick changed").toBeVisible();
  const message = (await alert.innerText()).trim();
  expect(message.length).toBeGreaterThan(0);
  await expect(useButton(tab.page), "after the conflict the stale tab turns view-only").toHaveCount(0, { timeout: 15_000 });
  await expect(dialogOf(tab.page).getByRole("status").filter({ hasText: CONTACT_NOTE })).toBeVisible();
  await tab.page.screenshot({ path: `${shots}/stale-tab-after-conflict.png` });
  await closeDialog(tab.page);
  await tab.page.reload();
  await expect(cardSwatch(tab.page, "espresso")).toHaveAttribute("aria-pressed", "true");
  saveJson("pick-stale-tab", "measures", { statuses, message });
  expectNoFindings(tab.findings, [/http-409/, /console: Failed to load resource/]);
});

test("4 publish: the guest page shows espresso (colour, heading font and its file, caps and trim), EN and AR routes at 390x844", async ({ page }) => {
  const findings = observe(page);
  const shots = evidenceDir("pick-guest-page");
  const template = templateById("espresso");
  const expected = expectedPrimary("espresso");
  await page.setViewportSize({ width: 390, height: 844 });
  await openEditor(page);
  // Publish sits on the first screen of "Your page", and only once something customers do not see yet: here, the picked template.
  await page.goto(editorUrl.split("?")[0]!);
  await page.getByTestId("page-bar").getByRole("button", { name: "Publish", exact: true }).click();
  await expect.poll(async () => (await (await page.request.get(`${WORKER}/b/${SLUG}`)).text()).includes(`--primary:${expected.shown}`), { timeout: 120_000, intervals: [1500], message: "the published page never carried the espresso colour" }).toBe(true);
  const rows: Record<string, unknown> = {};
  for (const lang of ["en", "ar"] as const) {
    await page.goto(`${WORKER}/b/${SLUG}${lang === "ar" ? "/ar" : ""}`, { waitUntil: "load" });
    await page.waitForTimeout(800);
    const facts = await guestFacts(page, "espresso");
    rows[lang] = facts;
    await page.screenshot({ path: `${shots}/guest-${lang}-390.png` });
    expect(facts.primary, `${lang}: --primary`).toBe(expected.shown);
    expect(facts.erroredFaces, `${lang}: fonts that failed to load`).toEqual([]);
    expect(facts.horizontalOverflowPx, `${lang}: horizontal overflow (px)`).toBeLessThanOrEqual(0);
    if (template.latin) expect(facts.latinFaceRule, `${lang}: the template's Latin heading font file ${template.latin.file} is declared`).toBe(true);
    if (facts.dir !== "rtl") {
      expect(facts.headingFamily, `${lang}: heading font family`).toContain("Poppins");
      if (template.touches.caps) expect(facts.headingTransform, `${lang}: capitals`).toBe("uppercase");
    } else if (template.arabic) {
      expect(facts.arabicFaceRule && facts.arabicLoaded, `${lang}: Arabic heading font ${template.arabic.file} declared and loaded`).toBe(true);
      expect(facts.headingFamily, `${lang}: Arabic heading family`).toContain("NexTapHeadAr");
    }
    if (facts.hasUpdate && typeof template.touches.strip === "string") expect(facts.updateBackground, `${lang}: trim line on .update`).toContain("gradient");
  }
  saveJson("pick-guest-page", "measures", { expectedPrimary: expected, rows });
  expectNoFindings(findings);
});


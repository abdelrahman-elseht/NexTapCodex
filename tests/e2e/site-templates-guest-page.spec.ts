// What a guest sees on the template pages: all 37 templates in EN and AR at 390x844 (74 named screenshots, colour, fonts, caps,
// trim, overflow), prices that never split from their currency at 320 and 390 (home and catalog panels), and the quick-action row
// sitting below the gold "Add to contacts" band when the page has no update text. Read-only: it changes no business state.
// The pages come from the owner preview route (every template, both languages) and the seeded published page /b/synthetic-profile.
// Run: npx.cmd playwright test -c tests/e2e/playwright.config.ts tests/e2e/site-templates-guest-page.spec.ts --project=desktop-chromium --workers=1
import { expect, test, type Page } from "@playwright/test";
import {
  BIZ, BRIEF_ORDER, SLUG, WORKER, ownerId, evidenceDir, expectNoFindings, expectedPrimary, guestFacts, observe, priceLineReport, saveJson, templateById, type Lang,
} from "./site-templates-helpers";

test.setTimeout(600_000);
// eslint-disable-next-line no-empty-pattern
test.beforeEach(({}, info) => { test.skip(info.project.name !== "desktop-chromium", "desktop-chromium only (screenshots are 1x)"); });

const previewUrl = (id: string, lang: Lang) => `${WORKER}/owner/businesses/${BIZ}/site-templates/${id}/preview?lang=${lang}`;

/** The preview route needs the owner identity; pages it loads (fonts, scripts) carry it too, which the Worker ignores. */
async function withOwnerIdentity(page: Page) {
  await page.route(`${WORKER}/**`, (route) => route.continue({ headers: { ...route.request().headers(), ...ownerId } }));
}
async function settle(page: Page) {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(500);
}

test("all 37 templates, EN and AR, 390x844: 74 screenshots; colour, fonts, caps, trim and no horizontal overflow checked on each", async ({ page }) => {
  const findings = observe(page);
  const shots = evidenceDir("guest-all-37");
  await page.setViewportSize({ width: 390, height: 844 });
  await withOwnerIdentity(page);
  const rows: Array<Record<string, unknown>> = [];
  for (const id of BRIEF_ORDER) {
    const template = templateById(id);
    const expected = expectedPrimary(id);
    for (const lang of ["en", "ar"] as const) {
      const label = `${id}-${lang}`;
      const response = await page.goto(previewUrl(id, lang), { waitUntil: "load" });
      await settle(page);
      await page.screenshot({ path: `${shots}/${label}.png`, fullPage: true });
      const facts = await guestFacts(page, id);
      rows.push({ id, requested: lang, status: response?.status(), catalogMain: expected.catalog, expectedAfterReadablePalette: expected.shown, onScreenPrimary: facts.primary, adjustedForReadability: expected.adjusted, ...facts });
      expect.soft(response?.status(), `${label}: HTTP status`).toBe(200);
      expect.soft(facts.primary, `${label}: --primary on screen (catalog main ${expected.catalog}${expected.adjusted ? `; readablePalette darkens it to ${expected.shown}` : ""})`).toBe(expected.shown);
      expect.soft(facts.horizontalOverflowPx, `${label}: horizontal overflow (px)`).toBeLessThanOrEqual(0);
      expect.soft(facts.erroredFaces, `${label}: fonts that failed to load`).toEqual([]);
      if (id !== "classic" && template.latin) expect.soft(facts.latinFaceRule, `${label}: Latin heading font ${template.latin.file} declared`).toBe(true);
      if (lang === "ar") {
        expect.soft([facts.dir, facts.lang], `${label}: Arabic page is RTL`).toEqual(["rtl", "ar"]);
        if (id !== "classic" && template.arabic) {
          expect.soft(facts.arabicFaceRule, `${label}: Arabic heading font ${template.arabic.file} declared`).toBe(true);
          expect.soft(facts.arabicLoaded, `${label}: Arabic heading font actually loaded`).toBe(true);
          expect.soft(facts.headingFamily, `${label}: Arabic heading family`).toContain("NexTapHeadAr");
        }
      } else if (id !== "classic") {
        expect.soft(facts.headingFamily, `${label}: English heading family`).toContain("Poppins");
        if (template.touches.caps) expect.soft(facts.headingTransform, `${label}: capitals`).toBe("uppercase");
      }
      if (id !== "classic" && facts.hasUpdate && typeof template.touches.strip === "string") expect.soft(facts.updateBackground, `${label}: trim line (${template.touches.strip}) on .update`).toContain("gradient");
    }
  }
  const adjusted = rows.filter((row) => row.adjustedForReadability === true && row.requested === "en").map((row) => `${row.id}: catalog ${row.catalogMain} -> shown ${row.onScreenPrimary}`);
  saveJson("guest-all-37", "primary-catalog-vs-screen", { count: rows.length, templatesAdjustedByReadablePalette: adjusted, rows });
  expect(rows.length, "captures taken").toBe(BRIEF_ORDER.length * 2);
  expectNoFindings(findings);
});

for (const width of [320, 390]) {
  test(`Arabic prices stay on one line with their currency at ${width}px (home and catalog panels, all 37 templates, plus the seeded /ar page)`, async ({ page }) => {
    const findings = observe(page);
    const shots = evidenceDir("guest-prices");
    await page.setViewportSize({ width, height: 700 });
    await withOwnerIdentity(page);
    const rows: Array<{ source: string; panel: string; prices: number; classes: string[]; wrapped: Array<{ text: string; cls: string; lines: number }> }> = [];
    async function measure(source: string) {
      for (const panel of ["home", "catalog"] as const) {
        if (panel === "catalog") {
          await page.locator('.tab[data-index="1"]').click();
          await page.waitForTimeout(700);
        }
        const prices = await page.evaluate(priceLineReport);
        rows.push({ source, panel, prices: prices.length, classes: [...new Set(prices.map((price) => price.cls.split(" ")[0] ?? ""))], wrapped: prices.filter((price) => price.lines > 1) });
      }
    }
    for (const id of BRIEF_ORDER) {
      await page.goto(previewUrl(id, "ar"), { waitUntil: "load" });
      await settle(page);
      await measure(`preview-${id}-ar`);
      if (id === "classic" || id === "bakesale") await page.screenshot({ path: `${shots}/${id}-ar-${width}-catalog.png`, fullPage: true });
    }
    await page.goto(`${WORKER}/b/${SLUG}/ar`, { waitUntil: "load" });
    await settle(page);
    await measure("published-seed-ar");
    const total = rows.reduce((sum, row) => sum + row.prices, 0);
    const kinds = [...new Set(rows.flatMap((row) => row.classes))];
    saveJson("guest-prices", `measures-${width}`, { width, rows: rows.length, totalPriceElements: total, priceClassesSeen: kinds, wrapped: rows.filter((row) => row.wrapped.length > 0) });
    expect(total, `price elements found at ${width}px (a check over zero prices proves nothing)`).toBeGreaterThan(0);
    for (const row of rows) expect.soft(row.wrapped, `${row.source} ${row.panel} at ${width}px: prices split over several lines`).toEqual([]);
    expect.soft(kinds.some((name) => name.includes("flip-price")), `flip prices were on screen to check (classes seen: ${kinds.join(", ")})`).toBe(true);
    expect.soft(kinds.some((name) => name.includes("deal-price")), `deal prices were on screen to check (classes seen: ${kinds.join(", ")})`).toBe(true);
    expectNoFindings(findings);
  });
}

test("quick-action row: with no update text it starts at or below the gold 'Add to contacts' band (320, 390 and 1440; EN and AR); with update text it does not enter the band either", async ({ page }) => {
  const findings = observe(page);
  const shots = evidenceDir("guest-quick-actions");
  const rows: Array<Record<string, unknown>> = [];
  async function bands() {
    return page.evaluate(() => {
      const band = document.querySelector<HTMLElement>(".contacts-band");
      const row = document.querySelector<HTMLElement>(".qa-row");
      const update = document.querySelector<HTMLElement>(".update");
      const bandBox = band?.getBoundingClientRect();
      const rowBox = row?.getBoundingClientRect();
      return { bandPresent: Boolean(band), rowPresent: Boolean(row), hasUpdate: Boolean(update), bandBottom: bandBox ? Math.round(bandBox.bottom * 10) / 10 : null, rowTop: rowBox ? Math.round(rowBox.top * 10) / 10 : null, followsBandDirectly: Boolean(band?.nextElementSibling?.classList.contains("quick")) };
    });
  }
  for (const width of [320, 390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    for (const lang of ["en", "ar"] as const) {
      await page.goto(`${WORKER}/b/${SLUG}${lang === "ar" ? "/ar" : ""}`, { waitUntil: "load" });
      await settle(page);
      await page.evaluate(() => window.scrollTo(0, 0));
      const facts = await bands();
      rows.push({ page: `published-${lang}`, width, ...facts });
      await page.screenshot({ path: `${shots}/seed-${lang}-${width}.png` });
      expect(facts.bandPresent && facts.rowPresent, `published ${lang} ${width}px: the gold band and the quick-action row are on the page`).toBe(true);
      expect(facts.hasUpdate, `published ${lang} ${width}px: this seeded page has no update text (the case being checked)`).toBe(false);
      expect(facts.rowTop!, `published ${lang} ${width}px: quick-action row top (${facts.rowTop}) must be at or below the gold band bottom (${facts.bandBottom})`).toBeGreaterThanOrEqual(facts.bandBottom! - 0.5);
    }
  }
  await withOwnerIdentity(page);
  for (const id of ["classic", "espresso", "neon"]) {
    await page.setViewportSize({ width: 390, height: 900 });
    await page.goto(previewUrl(id, "en"), { waitUntil: "load" });
    await settle(page);
    const facts = await bands();
    rows.push({ page: `preview-${id}-en`, width: 390, ...facts });
    await page.screenshot({ path: `${shots}/preview-${id}-en-390.png` });
    expect(facts.hasUpdate, `preview ${id}: the Northside demo has update text`).toBe(true);
    expect(facts.rowTop!, `preview ${id}: quick-action row top (${facts.rowTop}) vs gold band bottom (${facts.bandBottom})`).toBeGreaterThanOrEqual(facts.bandBottom! - 0.5);
  }
  saveJson("guest-quick-actions", "measures", rows);
  expectNoFindings(findings);
});

// The Vodafone Cash window in a browser: an amount typed on an Arabic or an English keyboard, whole or with piastres, in both
// page languages, on the 4x slower CPU. Orange Cash uses the same window (tests/unit/site-wallet-amount.test.ts runs both).
// Nothing is dialled: the page's jump to "tel:" is not followed here.
import { expect, test, type Page } from "@playwright/test";

const siteUrl = "http://127.0.0.1:8787/local/preview/site";
const CODE = "*9*7*01004060919*";
const NOTE = { en: "This code sends whole pounds: 122", ar: "هذا الكود يرسل جنيهات كاملة: 122" };

test.describe("wallet amount", () => {
  test.beforeEach(() => { test.skip(test.info().project.name !== "mobile-chromium", "Runs once, on the 390x844 mobile project."); });

  async function openWallet(page: Page, language: "en" | "ar") {
    const session = await page.context().newCDPSession(page);
    await session.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    await page.setExtraHTTPHeaders({ "x-local-test-staff": "test-admin" });
    await page.goto(language === "ar" ? `${siteUrl}?lang=ar` : siteUrl);
    await page.waitForFunction(() => {
      const preloader = document.getElementById("preloader");
      return !preloader || getComputedStyle(preloader).visibility === "hidden";
    }, undefined, { timeout: 30_000 });
    const tile = page.locator('button.pay[aria-controls="vf-sheet"]');
    await tile.scrollIntoViewIfNeeded();
    await tile.tap();
    await expect(page.locator("#vf-sheet")).toHaveJSProperty("open", true);
    await expect(page.locator("#vf-code")).toHaveText(`${CODE}…#`, { timeout: 15_000 });
    await expect(page.locator("#vf-dial")).toBeDisabled();
    await page.locator("#vf-amount").tap();
    return session;
  }
  const typeKeys = async (page: Page, text: string) => { for (const key of text) await page.keyboard.insertText(key); };
  const clear = (page: Page) => page.locator("#vf-amount").fill("");

  for (const language of ["en", "ar"] as const) {
    test(`${language}: Arabic and English amounts give one English code`, async ({ page }, info) => {
      test.slow();
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(String(error)));
      const session = await openWallet(page, language);
      const code = page.locator("#vf-code"), note = page.locator("#vf-sheet [role=status]");

      for (const text of ["١٢١", "121"]) {
        await typeKeys(page, text);
        await expect(page.locator("#vf-amount")).toHaveValue("121");
        await expect(code).toHaveText(`${CODE}121#`);
        await expect(note).toBeHidden();
        await expect(page.locator("#vf-dial")).toBeEnabled();
        await clear(page);
      }
      for (const text of ["١٢١٫٩٠", "121.90"]) {
        await typeKeys(page, text);
        await expect(page.locator("#vf-amount")).toHaveValue("121.90");
        await expect(code).toHaveText(`${CODE}122#`);
        await expect(note).toBeVisible();
        await expect(note).toHaveText(NOTE[language]);
        await clear(page);
        await expect(code).toHaveText(`${CODE}…#`);
        await expect(page.locator("#vf-dial")).toBeDisabled();
      }

      // a keyboard that composes the digits before it commits them
      await session.send("Input.imeSetComposition", { text: "١٢١", selectionStart: 3, selectionEnd: 3 });
      await session.send("Input.insertText", { text: "١٢١" });
      await expect(code).toHaveText(`${CODE}121#`);
      await page.locator("#vf-amount").blur();
      await expect(page.locator("#vf-amount")).toHaveValue("121");
      await expect(code).toHaveText(`${CODE}121#`);
      await clear(page);

      await typeKeys(page, "121.90");
      await expect(note).toBeVisible();
      await page.locator("#vf-sheet .pay-sheet").evaluate((sheet) => Promise.all(sheet.getAnimations({ subtree: true }).map((a) => a.finished.catch(() => undefined))));
      const box = (selector: string) => page.locator(selector).evaluate((el) => { const r = el.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom }; });
      const sheet = await box("#vf-sheet .pay-sheet"), said = await box("#vf-sheet [role=status]"), dial = await box("#vf-dial");
      expect(said.left).toBeGreaterThanOrEqual(sheet.left);
      expect(said.right).toBeLessThanOrEqual(sheet.right);
      expect(said.bottom).toBeLessThanOrEqual(dial.top);
      await page.screenshot({ path: info.outputPath(`wallet-${language}.png`) });
      expect(errors).toEqual([]);
    });
  }
});

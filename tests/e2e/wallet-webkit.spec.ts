// Throwaway: the wallet window in WebKit, the iPhone's engine, on this check branch only. Never merged.
import { execSync } from "node:child_process";
import { devices, expect, test, webkit } from "@playwright/test";
test("webkit: Arabic and English amounts", async ({ page: _unused }, info) => {
  test.skip(info.project.name !== "mobile-chromium");
  test.setTimeout(600_000);
  execSync("npx playwright install --with-deps webkit", { stdio: "inherit" });
  const browser = await webkit.launch();
  for (const lang of ["en", "ar"]) {
    const page = await (await browser.newContext({ ...devices["iPhone 13"], extraHTTPHeaders: { "x-local-test-staff": "test-admin" } })).newPage();
    await page.goto(`http://127.0.0.1:8787/local/preview/site${lang === "ar" ? "?lang=ar" : ""}`);
    await page.waitForFunction(() => { const p = document.getElementById("preloader"); return !p || getComputedStyle(p).visibility === "hidden"; }, undefined, { timeout: 60_000 });
    const tile = page.locator('button.pay[aria-controls="vf-sheet"]');
    await tile.scrollIntoViewIfNeeded(); await tile.tap();
    const code = page.locator("#vf-code"), amount = page.locator("#vf-amount"), note = page.locator("#vf-sheet [role=status]");
    await expect(code).toHaveText("*9*7*01004060919*…#", { timeout: 20_000 });
    await amount.tap();
    for (const [text, sent, rounded] of [["١٢١", "121", false], ["121", "121", false], ["١٢١٫٩٠", "122", true], ["121.90", "122", true]] as const) {
      await amount.fill("");
      for (const key of text) await page.keyboard.insertText(key);
      await expect(code).toHaveText(`*9*7*01004060919*${sent}#`);
      if (rounded) await expect(note).toBeVisible(); else await expect(note).toBeHidden();
    }
    await page.waitForTimeout(800);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${lang}.jpg`, type: "jpeg", quality: 28, scale: "css", clip: { x: 0, y: 130, width: 390, height: 420 } });
  }
  await browser.close();
});

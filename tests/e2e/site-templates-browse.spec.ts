// Owner template picker, browsing only (no pick is made): group tabs, one preview dialog for all 37 templates (N of 37, arrows,
// keys, swipe, stops at the ends), one iframe, preview size and colours, white strip, pinned Use button, keyboard, RTL,
// tap targets, reduced motion, slow network. The one-time pick itself is site-templates-pick.spec.ts.
// Run: npx.cmd playwright test -c tests/e2e/playwright.config.ts tests/e2e/site-templates-browse.spec.ts --workers=1
// Desktop project runs everything except "[touch]" tests, which belong to mobile-chromium. Shared helpers: site-templates-helpers.ts.
import { expect, test } from "@playwright/test";
import {
  BIZ, BRIEF_GROUP_SIZES, BRIEF_ORDER, GROUP_NAMES, GROUP_ORDER, TEMPLATE_COUNT, WORKER, ownerId,
  boxSizes, cardTab, catalogOrder, closeDialog, counterOf, dialogOf, dialogSwatch, evidenceDir, expectFreshBusiness,
  expectNoFindings, expectedPrimary, frameBox, iframeCount, nextButton, observe, openEditor, openTemplate, ownerPalettes,
  previewFacts, previousButton, rightEdgeWhite, saveJson, setOwnerLanguage, templateById, templatesOf, useButton, waitPreviewLoaded,
} from "./site-templates-helpers";

test.setTimeout(180_000);
/** Ember opens the bold group, so the dialog counter reads this number when it is opened from the keyboard. */
const EMBER_AT = BRIEF_ORDER.indexOf("ember") + 1;

test.describe("picker browsing, desktop project", () => {
  // eslint-disable-next-line no-empty-pattern
  test.beforeEach(({}, info) => { test.skip(info.project.name !== "desktop-chromium", "desktop-chromium only"); });

  test("the card shows 4 group tabs in order; each tab shows only its own swatches (10 + 11 + 7 + 9 = 37)", async ({ page }) => {
    const findings = observe(page);
    const shots = evidenceDir("browse-tabs");
    await page.setViewportSize({ width: 1440, height: 900 });
    await openEditor(page);
    expect(catalogOrder(), "catalog order (group by group) equals the owner brief's order").toEqual(BRIEF_ORDER);
    const tablist = page.getByRole("tablist", { name: "Template groups" });
    expect(await tablist.getByRole("tab").allTextContents(), "tab names in order").toEqual(GROUP_ORDER.map((group) => GROUP_NAMES.en[group]));
    const palettes = await ownerPalettes(page);
    const currentGroup = templateById(palettes.brand.siteTemplateId ?? "classic").group;
    await expect(cardTab(page, currentGroup), `the tab of the current template (${palettes.brand.siteTemplateId ?? "classic"}) is open at load`).toHaveAttribute("aria-selected", "true");
    const seen: string[] = [];
    for (const group of GROUP_ORDER) {
      await cardTab(page, group).click();
      await expect(cardTab(page, group)).toHaveAttribute("aria-selected", "true");
      const ids = await page.locator(`#picker-${group}-panel [data-template]`).evaluateAll((els) => els.map((el) => el.getAttribute("data-template") ?? ""));
      expect(ids, `${group} swatches in catalog order`).toEqual(templatesOf(group).map((item) => item.id));
      expect(ids.length, `${group} swatch count`).toBe(BRIEF_GROUP_SIZES[group]);
      expect(await page.locator("[data-template]").count(), `only the ${group} swatches are in the card`).toBe(ids.length);
      seen.push(...ids);
      await page.screenshot({ path: `${shots}/tab-${group}.png` });
    }
    expect(seen, "all 37 swatches across the 4 tabs, in the brief's order").toEqual(BRIEF_ORDER);
    expectNoFindings(findings);
  });

  test("Arabic owner app: tab names and order, RTL, English swatch names, counter, arrows, reversed arrow keys, no horizontal scroll", async ({ page }) => {
    const findings = observe(page);
    const shots = evidenceDir("browse-arabic");
    await page.setViewportSize({ width: 1440, height: 900 });
    await openEditor(page);
    await setOwnerLanguage(page, "ar");
    const tablist = page.getByRole("tablist", { name: "مجموعات القوالب" });
    expect(await tablist.getByRole("tab").allTextContents(), "Arabic tab names in order").toEqual(GROUP_ORDER.map((group) => GROUP_NAMES.ar[group]));
    expect(await tablist.evaluate((el) => el.getAttribute("dir")), "tab list direction").toBe("rtl");
    for (const group of GROUP_ORDER) {
      await cardTab(page, group).click();
      const names = await page.locator(`#picker-${group}-panel [data-template]`).allTextContents();
      expect(names.map((name) => name.trim()), `${group} swatch names stay English in the Arabic app`).toEqual(templatesOf(group).map((item) => item.nameEn));
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), "page horizontal overflow (px)").toBeLessThanOrEqual(0);
    await openTemplate(page, "olive");
    await waitPreviewLoaded(page);
    await expect(counterOf(page)).toHaveText(`3 من ${TEMPLATE_COUNT}`);
    await expect(nextButton(page, "ar")).toBeEnabled();
    await expect(previousButton(page, "ar")).toBeEnabled();
    const facts = await previewFacts(page);
    expect(facts.src, "preview asks for the Arabic page").toContain("lang=ar");
    expect([facts.dir, facts.lang], "the page inside the preview is RTL Arabic").toEqual(["rtl", "ar"]);
    await page.screenshot({ path: `${shots}/dialog-olive-ar.png` });
    // In Arabic the page flips: ArrowLeft goes to the next template, ArrowRight to the previous one.
    await page.keyboard.press("ArrowLeft");
    await expect(counterOf(page)).toHaveText(`4 من ${TEMPLATE_COUNT}`);
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    await expect(counterOf(page)).toHaveText(`2 من ${TEMPLATE_COUNT}`);
    expect(await page.evaluate(() => document.querySelector("dialog[open]")!.scrollWidth - document.querySelector("dialog[open]")!.clientWidth), "dialog horizontal overflow (px)").toBeLessThanOrEqual(0);
    await closeDialog(page);
    expectNoFindings(findings);
  });

  test("one dialog browses all 37 in order with Next and Previous: N of 37, one iframe, stops at both ends, template colours on screen", async ({ page }) => {
    const findings = observe(page);
    const shots = evidenceDir("browse-all-37");
    await page.setViewportSize({ width: 390, height: 844 });
    await openEditor(page);
    const baselineFrames = await iframeCount(page);
    await openTemplate(page, "classic");
    const table: Array<Record<string, unknown>> = [];
    for (let index = 0; index < BRIEF_ORDER.length; index += 1) {
      const id = BRIEF_ORDER[index]!;
      await expect(counterOf(page), `counter on ${id}`).toHaveText(`${index + 1} of ${TEMPLATE_COUNT}`);
      await waitPreviewLoaded(page);
      const facts = await previewFacts(page);
      expect(facts.src, `preview route for ${id}`).toBe(`/owner/businesses/${BIZ}/site-templates/${id}/preview?lang=en`);
      expect(facts.src, "the old preview path is not used").not.toContain("site-template-preview");
      const box = await frameBox(page);
      expect(box.iframesInDialog, `iframes in the dialog on ${id}`).toBe(1);
      expect(box.iframesInDocument, `iframes in the document on ${id}`).toBe(baselineFrames + 1);
      const expected = expectedPrimary(id);
      table.push({ id, catalogMain: expected.catalog, expectedAfterReadablePalette: expected.shown, adjustedForReadability: expected.adjusted, onScreenPrimary: facts.primary });
      expect(facts.primary, `${id}: --primary on screen (catalog main ${expected.catalog}${expected.adjusted ? `, readablePalette adjusts it to ${expected.shown}` : ""})`).toBe(expected.shown);
      await expect(dialogSwatch(page, id), `strip marks ${id} as current`).toHaveAttribute("aria-pressed", "true");
      await expect(page.locator(`#dialog-${templateById(id).group}-tab`), `bottom tab follows ${id}`).toHaveAttribute("aria-selected", "true");
      await page.screenshot({ path: `${shots}/${String(index + 1).padStart(2, "0")}-${id}.png` });
      if (index === 0) await expect(previousButton(page), "Previous is disabled on the first").toBeDisabled();
      if (index < BRIEF_ORDER.length - 1) await nextButton(page).click();
    }
    saveJson("browse-all-37", "primary-catalog-vs-screen", table);
    await expect(nextButton(page), "Next is disabled on the last").toBeDisabled();
    await page.keyboard.press("ArrowRight");
    await expect(counterOf(page), "ArrowRight on the last does not wrap").toHaveText(`${TEMPLATE_COUNT} of ${TEMPLATE_COUNT}`);
    for (let index = BRIEF_ORDER.length - 2; index >= 0; index -= 1) {
      await previousButton(page).click();
      await expect(counterOf(page), `going back to ${BRIEF_ORDER[index]}`).toHaveText(`${index + 1} of ${TEMPLATE_COUNT}`);
    }
    await page.keyboard.press("ArrowLeft");
    await expect(counterOf(page), "ArrowLeft on the first does not wrap").toHaveText(`1 of ${TEMPLATE_COUNT}`);
    await closeDialog(page);
    expect(await iframeCount(page), "iframes after closing").toBe(baselineFrames);
    expectNoFindings(findings);
  });

  test("keyboard only: Tab reaches the swatches, Enter and Space open, arrow keys step, Escape closes and focus returns to the swatch", async ({ page }) => {
    const findings = observe(page);
    const shots = evidenceDir("browse-keyboard");
    await page.setViewportSize({ width: 1440, height: 900 });
    await openEditor(page);
    const focusedTemplate = () => page.evaluate(() => (document.activeElement as HTMLElement | null)?.getAttribute("data-template") ?? document.activeElement?.tagName ?? "");
    await cardTab(page, "calm").focus();
    await page.keyboard.press("Tab");
    expect(await focusedTemplate(), "first Tab from the open tab lands on the first swatch").toBe("classic");
    await page.keyboard.press("Tab");
    expect(await focusedTemplate()).toBe("espresso");
    const ring = await page.evaluate(() => { const style = getComputedStyle(document.activeElement!); return { boxShadow: style.boxShadow, outlineStyle: style.outlineStyle, outlineWidth: style.outlineWidth }; });
    expect(ring.boxShadow !== "none" || (ring.outlineStyle !== "none" && parseFloat(ring.outlineWidth) > 0), `visible focus ring on the swatch (${JSON.stringify(ring)})`).toBe(true);
    await page.screenshot({ path: `${shots}/focus-ring-espresso.png` });
    await page.keyboard.press("Enter");
    await expect(dialogOf(page)).toHaveCount(1);
    await expect(counterOf(page)).toHaveText(`2 of ${TEMPLATE_COUNT}`);
    await page.keyboard.press("Escape");
    await expect(dialogOf(page)).toHaveCount(0);
    expect(await focusedTemplate(), "focus returns to the swatch that opened the dialog (Enter)").toBe("espresso");
    // Arrow keys on the tab list move between groups; Tab then reaches that group's first swatch; Space opens it.
    await cardTab(page, "calm").focus();
    await page.keyboard.press("ArrowRight");
    await expect(cardTab(page, "bold")).toHaveAttribute("aria-selected", "true");
    await page.keyboard.press("End");
    await expect(cardTab(page, "bright")).toHaveAttribute("aria-selected", "true");
    await page.keyboard.press("Home");
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("Tab");
    expect(await focusedTemplate()).toBe("ember");
    await page.keyboard.press("Space");
    await expect(dialogOf(page)).toHaveCount(1);
    await expect(counterOf(page)).toHaveText(`${EMBER_AT} of ${TEMPLATE_COUNT}`);
    await page.keyboard.press("ArrowRight");
    await expect(counterOf(page), "ArrowRight steps to the next template").toHaveText(`${EMBER_AT + 1} of ${TEMPLATE_COUNT}`);
    await page.keyboard.press("ArrowLeft");
    await expect(counterOf(page)).toHaveText(`${EMBER_AT} of ${TEMPLATE_COUNT}`);
    await page.screenshot({ path: `${shots}/dialog-ember.png` });
    await page.keyboard.press("Escape");
    await expect(dialogOf(page)).toHaveCount(0);
    expect(await focusedTemplate(), "focus returns to the swatch that opened the dialog (Space)").toBe("ember");
    expectNoFindings(findings);
  });

  for (const [width, height] of [[390, 844], [1440, 900]] as const) {
    test(`preview fills the dialog and shows the template's colours, with no white strip, at ${width}x${height} (EN and AR, one template per group)`, async ({ page }) => {
      const findings = observe(page);
      const shots = evidenceDir(`browse-preview-fill-${width}`);
      await page.setViewportSize({ width, height });
      await openEditor(page);
      const rows: Array<Record<string, unknown>> = [];
      for (const lang of ["en", "ar"] as const) {
        await setOwnerLanguage(page, lang);
        for (const id of ["espresso", "neon", "riot", "cobalt"]) {
          await openTemplate(page, id);
          await waitPreviewLoaded(page);
          await page.waitForTimeout(600);
          const box = await frameBox(page);
          const facts = await previewFacts(page);
          const edge = await rightEdgeWhite(page, 4);
          const label = `${width}px ${lang} ${id}`;
          rows.push({ label, ...box, heightShare: Number((box.iframeHeight / Math.max(1, box.bodyHeight)).toFixed(3)), primary: facts.primary, isWide: facts.isWide, whiteInRightmost4px: edge.white, whiteInReferenceStrip: edge.reference, sampledPixels: edge.sampledPixels });
          expect.soft(box.iframeHeight, `${label}: iframe height (${box.iframeHeight}px) must be at least 90 % of the dialog body (${box.bodyHeight}px)`).toBeGreaterThanOrEqual(box.bodyHeight * 0.9);
          expect.soft(box.bodyHeight, `${label}: dialog body height`).toBeGreaterThan(200);
          expect.soft(Math.abs(box.iframeWidth - box.bodyWidth), `${label}: iframe width ${box.iframeWidth} vs body ${box.bodyWidth}`).toBeLessThanOrEqual(1);
          expect.soft(facts.primary, `${label}: --primary shown by the page inside the preview`).toBe(expectedPrimary(id).shown);
          expect.soft(facts.isWide, `${label}: html.is-wide must be absent in the preview`).toBe(false);
          expect.soft(edge.white, `${label}: white pixels in the iframe's rightmost 4 px (reference strip 12 px further in: ${edge.reference})`).toBe(0);
          await page.screenshot({ path: `${shots}/${lang}-${id}.png` });
          await closeDialog(page);
        }
      }
      saveJson(`browse-preview-fill-${width}`, "measures", rows);
      expectNoFindings(findings);
    });
  }

  test("20 quick open/close cycles and 30 quick Next/Previous clicks: no stuck dialog, never more than one preview iframe, none left behind", async ({ page }) => {
    const findings = observe(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    const loads = { count: 0, urls: [] as string[] };
    await openEditor(page, { counter: loads });
    const baseline = await iframeCount(page);
    const started = Date.now();
    const cycleIds = [...BRIEF_ORDER, "espresso", "ember", "neon", "sky"];
    for (const id of cycleIds) {
      await openTemplate(page, id);
      const box = await frameBox(page);
      expect(box.iframesInDialog, `iframes in the dialog while ${id} is open`).toBe(1);
      expect(box.iframesInDocument, `iframes in the document while ${id} is open`).toBe(baseline + 1);
      await page.keyboard.press("Escape");
      await expect(dialogOf(page)).toHaveCount(0, { timeout: 10_000 });
      expect(await page.locator("dialog iframe").count(), `iframes left in the closed dialog after ${id}`).toBe(0);
    }
    const cycleMs = Date.now() - started;
    await openTemplate(page, "classic");
    for (let step = 0; step < TEMPLATE_COUNT - 1; step += 1) await nextButton(page).click({ noWaitAfter: true });
    await expect(counterOf(page)).toHaveText(`${TEMPLATE_COUNT} of ${TEMPLATE_COUNT}`);
    for (let step = 0; step < TEMPLATE_COUNT - 1; step += 1) await previousButton(page).click({ noWaitAfter: true });
    await expect(counterOf(page)).toHaveText(`1 of ${TEMPLATE_COUNT}`);
    await waitPreviewLoaded(page);
    expect((await frameBox(page)).iframesInDocument, "iframes in the document after the click storm").toBe(baseline + 1);
    await closeDialog(page);
    await page.waitForTimeout(1000);
    expect(await iframeCount(page), "iframes after 20 cycles and 30 steps").toBe(baseline);
    saveJson("browse-rapid", "measures", { cycles: cycleIds.length, cycleMs, baselineIframes: baseline, previewLoadsRequested: loads.count });
    expectNoFindings(findings);
  });

  test("the Use button, counter, arrows and bottom tabs are visible without scrolling at 390x844 and 320x568, with the preview still tall", async ({ page }) => {
    const findings = observe(page);
    const shots = evidenceDir("browse-pinned");
    await openEditor(page);
    await expectFreshBusiness(page);
    for (const [width, height] of [[390, 844], [320, 568]] as const) {
      await page.setViewportSize({ width, height });
      await openTemplate(page, "ember");
      await waitPreviewLoaded(page);
      for (const [name, locator] of [["Use this template", useButton(page)], ["counter", counterOf(page)], ["Next", nextButton(page)], ["Previous", previousButton(page)], ["bottom group tabs", dialogOf(page).getByRole("tablist")], ["swatch strip", dialogSwatch(page, "ember")]] as const) {
        await expect(locator, `${name} fully in the viewport at ${width}x${height}`).toBeInViewport({ ratio: 1 });
      }
      const button = await useButton(page).boundingBox();
      expect(button!.y + button!.height, `Use button bottom edge at ${width}x${height}`).toBeLessThanOrEqual(height);
      const box = await frameBox(page);
      expect(box.iframeHeight, `preview height at ${width}x${height}`).toBeGreaterThanOrEqual(box.bodyHeight * 0.9);
      expect(box.bodyHeight, `preview body height at ${width}x${height} (the controls must not squeeze it away)`).toBeGreaterThanOrEqual(200);
      await page.screenshot({ path: `${shots}/${width}x${height}.png` });
      await closeDialog(page);
    }
    expectNoFindings(findings);
  });

  for (const [width, height] of [[320, 568], [1440, 900]] as const) {
    test(`${width}x${height}: no horizontal scroll, and every swatch, arrow and the Use button is at least 44x44 px`, async ({ page }) => {
      const findings = observe(page);
      const shots = evidenceDir("browse-responsive");
      await page.setViewportSize({ width, height });
      await openEditor(page);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), `page horizontal overflow at ${width}`).toBeLessThanOrEqual(0);
      const small: string[] = [];
      for (const group of GROUP_ORDER) {
        await cardTab(page, group).click();
        for (const size of await boxSizes(page.locator(`#picker-${group}-panel [data-template]`))) if (size.width < 44 || size.height < 44) small.push(`card ${size.id} ${size.width}x${size.height}`);
        for (const size of await boxSizes(cardTab(page, group))) if (size.height < 44) small.push(`card tab ${size.id} ${size.width}x${size.height}`);
      }
      await page.screenshot({ path: `${shots}/card-${width}x${height}.png` });
      await openTemplate(page, "olive");
      await waitPreviewLoaded(page);
      const dialogSizes = [
        ...(await boxSizes(dialogSwatch(page, "olive"))), ...(await boxSizes(nextButton(page))), ...(await boxSizes(previousButton(page))), ...(await boxSizes(dialogOf(page).getByRole("button", { name: "Close" }))),
        ...(await boxSizes(useButton(page))),
      ];
      for (const size of dialogSizes) if (size.width < 44 || size.height < 44) small.push(`dialog ${size.id} ${size.width}x${size.height}`);
      const tabs = await boxSizes(dialogOf(page).getByRole("tab"));
      const dialogOverflow = await page.evaluate(() => { const element = document.querySelector("dialog[open]")!; return element.scrollWidth - element.clientWidth; });
      await page.screenshot({ path: `${shots}/dialog-${width}x${height}.png` });
      saveJson("browse-responsive", `measures-${width}x${height}`, { dialogSizes, groupTabSizes: tabs, undersized: small, dialogOverflowPx: dialogOverflow });
      expect(small, `controls under 44x44 px at ${width}x${height}`).toEqual([]);
      expect(dialogOverflow, "dialog horizontal overflow (px)").toBeLessThanOrEqual(0);
      expect(tabs.filter((size) => size.height < 44).map((size) => `${size.id} ${size.width}x${size.height}`), "group tabs in the dialog under 44 px tall (the 44 px rule for tap targets)").toEqual([]);
      await closeDialog(page);
      expectNoFindings(findings);
    });
  }

  test("slow 3G (400 kbps, 400 ms) and 4x CPU: the dialog opens at once, the preview eventually renders, no white strip; times recorded", async ({ page }) => {
    const findings = observe(page);
    const shots = evidenceDir("browse-slow-3g");
    await page.setViewportSize({ width: 390, height: 844 });
    const bytes = (await (await page.request.get(`${WORKER}/owner/businesses/${BIZ}/site-templates/espresso/preview?lang=en`, { headers: ownerId })).body()).length;
    // The preview HTML reaches the iframe through the app's request proxy, which CDP throttling cannot shape; this delay is the
    // 400 ms round trip plus the time the page's bytes need at 400 kbps, so the timing reflects the throttled phone.
    const delayMs = 400 + Math.ceil((bytes * 8) / 400);
    await openEditor(page, { delayMs });
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Network.enable");
    await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 400, downloadThroughput: 50_000, uploadThroughput: 50_000 });
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    const tapped = Date.now();
    await openTemplate(page, "espresso");
    await expect(counterOf(page)).toBeVisible();
    const shellMs = Date.now() - tapped;
    const whileLoading = await page.evaluate(() => {
      const frame = document.querySelector<HTMLIFrameElement>("dialog[open] iframe");
      const spinner = document.querySelector<HTMLElement>("dialog[open] [aria-busy='true'] [role='status'][aria-label]");
      const box = spinner?.getBoundingClientRect();
      return { iframeHasContent: Boolean(frame?.contentDocument?.body?.textContent?.trim()), loadingIndicator: Boolean(box && box.width > 0 && box.height > 0 && getComputedStyle(spinner!).visibility === "visible"), spinnerLabel: spinner?.getAttribute("aria-label") ?? null };
    });
    await page.screenshot({ path: `${shots}/while-loading.png` });
    await waitPreviewLoaded(page, 120_000);
    const previewMs = Date.now() - tapped;
    await page.waitForTimeout(800);
    await page.screenshot({ path: `${shots}/rendered.png` });
    const edge = await rightEdgeWhite(page, 4);
    const box = await frameBox(page);
    await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
    saveJson("browse-slow-3g", "measures", { previewBytes: bytes, injectedDelayMs: delayMs, dialogShellVisibleMs: shellMs, firstPreviewPaintMs: previewMs, whileLoading, whiteInRightmost4px: edge.white, frame: box });
    expect(shellMs, "the dialog (counter, buttons) is on screen quickly even before the preview arrives").toBeLessThan(3000);
    expect(box.iframeHeight, "preview height after load").toBeGreaterThanOrEqual(box.bodyHeight * 0.9);
    expect(edge.white, "white pixels in the rightmost 4 px after load").toBe(0);
    expect(whileLoading.iframeHasContent, "the preview had not arrived yet when the loading state was read (otherwise the check proves nothing)").toBe(false);
    expect(whileLoading.loadingIndicator, `a visible loading state in the preview area while the preview loads (preview page took ${previewMs} ms)`).toBe(true);
    expect(whileLoading.spinnerLabel, "the loading state is named for screen readers").toBe("Loading preview");
    await expect(dialogOf(page).getByRole("status", { name: "Loading preview" }), "the loading state is gone once the preview has loaded").toHaveCount(0);
    await expect(dialogOf(page).locator("[aria-busy='true']"), "the preview area is no longer busy").toHaveCount(0);
    expectNoFindings(findings);
  });

  test("reduced motion and normal motion: the dialog opens, shows the preview, closes with Escape, the backdrop and the Close button", async ({ browser }) => {
    const shots = evidenceDir("browse-motion");
    const timings: Record<string, unknown> = {};
    for (const reducedMotion of ["reduce", "no-preference"] as const) {
      const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion, locale: "en-US" });
      const page = await context.newPage();
      const findings = observe(page);
      await openEditor(page);
      const started = Date.now();
      await openTemplate(page, "neon");
      await waitPreviewLoaded(page);
      const openedMs = Date.now() - started;
      await page.waitForTimeout(800);
      const box = await frameBox(page);
      expect(box.iframeHeight, `${reducedMotion}: preview height after open`).toBeGreaterThanOrEqual(box.bodyHeight * 0.9);
      await page.screenshot({ path: `${shots}/${reducedMotion}-open.png` });
      await closeDialog(page);
      await openTemplate(page, "crimson");
      await dialogOf(page).getByRole("button", { name: "Close" }).click();
      await expect(dialogOf(page), `${reducedMotion}: Close button closes`).toHaveCount(0, { timeout: 10_000 });
      await openTemplate(page, "sky");
      await page.mouse.click(20, 450);
      await expect(dialogOf(page), `${reducedMotion}: a tap on the backdrop closes`).toHaveCount(0, { timeout: 10_000 });
      await expect(page.locator("dialog").first(), `${reducedMotion}: no dialog left visible`).toBeHidden();
      timings[reducedMotion] = { openedMs, iframeHeight: box.iframeHeight, bodyHeight: box.bodyHeight };
      expectNoFindings(findings);
      await context.close();
    }
    saveJson("browse-motion", "measures", timings);
  });

  test("unknown template id in the preview route answers 404 (not the owner app, not a 500); a known id answers the page", async ({ request }) => {
    const unknown = await request.get(`${WORKER}/owner/businesses/${BIZ}/site-templates/not-a-template/preview?lang=en`, { headers: ownerId });
    const known = await request.get(`${WORKER}/owner/businesses/${BIZ}/site-templates/espresso/preview?lang=en`, { headers: ownerId });
    const oldPath = await request.get(`${WORKER}/owner/businesses/${BIZ}/site-template-preview/espresso?lang=en`, { headers: ownerId });
    const noOwner = await request.get(`${WORKER}/owner/businesses/${BIZ}/site-templates/espresso/preview?lang=en`);
    saveJson("browse-unknown-ids", "measures", { unknown: unknown.status(), known: known.status(), oldPath: oldPath.status(), withoutIdentity: noOwner.status() });
    expect(unknown.status(), "unknown template id").toBe(404);
    expect(known.status(), "known template id").toBe(200);
    expect(oldPath.status(), "the old preview path no longer serves the preview").not.toBe(200);
    expect(noOwner.status(), "no owner identity").toBeGreaterThanOrEqual(401);
  });
});

test.describe("picker browsing, touch", () => {
  // eslint-disable-next-line no-empty-pattern
  test.beforeEach(({}, info) => { test.skip(info.project.name !== "mobile-chromium", "[touch] tests run on mobile-chromium only"); });

  test("[touch] swiping the bottom area of the dialog steps to the next and previous template (reversed in Arabic)", async ({ page }) => {
    const findings = observe(page);
    const shots = evidenceDir("browse-swipe");
    await openEditor(page);
    const baselineFrames = await iframeCount(page);
    const cdp = await page.context().newCDPSession(page);
    async function swipe(fromX: number, toX: number) {
      const box = await dialogOf(page).getByRole("tablist").boundingBox();
      const y = box!.y + box!.height / 2;
      await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: fromX, y }] });
      for (let step = 1; step <= 6; step += 1) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: fromX + ((toX - fromX) * step) / 6, y }] });
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    }
    await openTemplate(page, "espresso");
    await waitPreviewLoaded(page);
    await swipe(300, 80);
    await expect(counterOf(page), "swipe left in English goes to the next template").toHaveText(`3 of ${TEMPLATE_COUNT}`);
    await page.screenshot({ path: `${shots}/after-swipe-left-en.png` });
    await swipe(80, 300);
    await expect(counterOf(page), "swipe right in English goes back").toHaveText(`2 of ${TEMPLATE_COUNT}`);
    await swipe(200, 180);
    await expect(counterOf(page), "a 20 px drag is not a swipe").toHaveText(`2 of ${TEMPLATE_COUNT}`);
    await closeDialog(page);
    await setOwnerLanguage(page, "ar");
    await openTemplate(page, "espresso");
    await swipe(300, 80);
    await expect(counterOf(page), "swipe left in Arabic goes to the previous template").toHaveText(`1 من ${TEMPLATE_COUNT}`);
    await page.screenshot({ path: `${shots}/after-swipe-left-ar.png` });
    await swipe(80, 300);
    await expect(counterOf(page), "swipe right in Arabic goes to the next template").toHaveText(`2 من ${TEMPLATE_COUNT}`);
    await closeDialog(page);
    expect(await iframeCount(page), "no preview iframe left").toBe(baselineFrames);
    expectNoFindings(findings);
  });
});


// Follows a lesson's own steps on the phone the way an owner would (tap, fill, see, done), as far as the last picture
// wanted from it, and photographs each wanted step before doing it.
import { findMarked, goTo, marked, reveal, settle } from "./browser.mjs";

/** The button pressed inside a lit list to bring up what the step waits for. */
const PRESS = {
  "loyalty.pin-input": /New PIN|رقم جديد/,
  "loyalty.tables-input": /^(Tables|الطاولات)$/,
  "collaborators.access": /@/,
  "schedules.form": /New schedule|جدول جديد|^(Edit|تحرير)$/,
  "schedules.confirm": /Cancel schedule|إلغاء الجدول/,
  "leads.confirm": /^(Delete|حذف)/,
  "offers.form": /^(Edit|تعديل|تحرير)$/,
  "offers.end.confirm": /End offer|إنهاء/,
  "loyalty.fix-confirm": /^(Save|حفظ)$/,
};
/** A lit list whose own row button saves. */
const PRESS_DONE = { "loyalty.staff": /Turn off|إيقاف/, "loyalty.phones": /Turn off|إيقاف/ };
/** Screens that save by themselves show Publish only once something changed, so reading these changes something. */
const CHANGES = {
  "order.types": (page) => page.locator('[data-help="order.types"] button').last().click(),
  "wifi.section": async (page) => {
    await page.locator("#wifi-password").fill("guest-wifi-2026");
    await page.locator("#wifi-password").press("Tab");
  },
};
/** Taps that open the phone's own questions; nothing later in these lessons needs their answer. */
const ASKS_THE_PHONE = new Set(["pager.connect", "pager.counter"]);
const SUCCESS = ["saved", "published", "sent", "offline"];
/** The Pages screen's preview gets what is left of the screen: on a taller phone a part and its pill are both in sight. */
const PHONE = { width: 390, height: 844 };
const TALL = { width: 390, height: 1400 };

const EDIT_FRAME = 'iframe[data-testid="live-editor-preview"]';

/** A part of the Pages preview, brought on screen: its tab opened and the preview scrolled to it. */
async function part(page, preview, anchor, where) {
  const frame = page.frameLocator(EDIT_FRAME);
  await frame.locator(".nextap-editor-toolbar").first().waitFor({ state: "attached" });
  const section = anchor.split(".")[1];
  const panel = preview.sections[section];
  if (panel) {
    const tab = frame.locator(`.tab[data-index="${preview.panels.indexOf(panel)}"]`);
    if ((await tab.getAttribute("aria-current")) !== "page") { await tab.click(); await settle(page); }
  }
  const element = frame.locator(preview.selector(anchor)).filter({ visible: true }).first();
  await element.waitFor({ state: "attached" }).catch(() => { throw new Error(`help-shots: ${where}: the preview has no ${anchor}`); });
  await element.evaluate((node) => node.scrollIntoView({ block: "center", inline: "nearest", behavior: "instant" }));
  await settle(page);
  return element;
}

/** The part's box and its Edit pill's, on the owner's screen. */
async function partBoxes(page, element) {
  const box = await element.boundingBox();
  const pills = page.frameLocator(EDIT_FRAME).locator(".nextap-editor-pill:not([hidden])").filter({ visible: true });
  for (let index = 0; index < await pills.count(); index += 1) {
    const pill = await pills.nth(index).boundingBox();
    if (pill && pill.y >= box.y - pill.height - 10 && pill.y <= box.y + 10 && pill.x >= box.x - 4 && pill.x + pill.width <= box.x + box.width + 4) {
      return { box, pill };
    }
  }
  return { box };
}

/** What the ring goes around: the part with its pill, or only the pill when the part is too tall for a picture. */
function ringArea({ box, pill }) {
  if (!pill) return box;
  if (box.height > 170) return pill;
  const x = Math.min(box.x, pill.x);
  const y = Math.min(box.y, pill.y);
  return { x, y, width: Math.max(box.x + box.width, pill.x + pill.width) - x, height: Math.max(box.y + box.height, pill.y + pill.height) - y };
}

/** A tap on the part itself: the preview's bridge opens its window, whatever else lies over it. */
async function tapPart(page, preview, anchor, where) {
  await (await part(page, preview, anchor, where)).evaluate((node) => node.click());
  await settle(page);
}

const shown = (page, anchor) => marked(page, anchor).isVisible();

/** Presses the control, or the button inside it that `name` says (else its first). */
async function press(page, anchor, name, where) {
  const element = await findMarked(page, anchor, where);
  if (name) {
    const button = element.getByRole("button", { name }).filter({ visible: true }).first();
    if (await button.count()) return button.click();
  }
  if (await element.evaluate((node) => node.matches("button, summary, a, label, input"))) return element.click();
  return element.locator("button:not([disabled]), summary").filter({ visible: true }).first().click();
}

/** The input of a fill step: the marked control, or the one inside it. */
async function input(page, anchor, where) {
  const element = await findMarked(page, anchor, where);
  return (await element.evaluate((node) => node.matches("input, textarea, select"))) ? element : element.locator("input, textarea, select").first();
}

/** Picks in a list of choices what a later Save needs: the first two. */
async function choose(page, anchor, where) {
  const choices = (await findMarked(page, anchor, where)).locator('button[aria-pressed="false"]:not([disabled]), input[type="checkbox"]:not(:checked)').filter({ visible: true });
  for (let left = 2; left > 0 && await choices.count(); left -= 1) await choices.first().click();
}

async function act(page, step, { preview, where }) {
  if (step.via?.over && await shown(page, step.via.anchor)) { await press(page, step.via.anchor, undefined, where); await settle(page); }
  if (step.kind === "read") return CHANGES[step.anchor]?.(page);
  if (step.kind === "fill") return (await input(page, step.anchor, where)).press("Tab");
  if (step.kind === "see") {
    if (step.gone) {
      await press(page, step.anchor, undefined, where);
      return marked(page, step.anchor).waitFor({ state: "hidden" });
    }
    if (ASKS_THE_PHONE.has(step.anchor) || (!step.fresh && !step.anchor.startsWith("page.") && await shown(page, step.appears))) return;
    const rows = page.locator(`[data-help="${step.appears}"]`);
    const before = await rows.count();
    if (step.anchor.startsWith("page.")) await tapPart(page, preview, step.anchor, where);
    // Any part opens a window; closing it leaves the part's Move and Hide bar.
    else if (step.anchor === "pages.preview") await tapPart(page, preview, "page.about", where);
    // A style other than the one the page has: its preview brings up the Use button.
    else if (step.anchor === "template.choices") await page.locator('[data-help="template.choices"] button[data-template][aria-pressed="false"]').first().click();
    // Save asks first, and only once the count differs from the card's.
    else if (step.appears === "loyalty.fix-confirm") {
      await (await findMarked(page, step.anchor, where)).getByRole("button").first().click();
      await press(page, step.anchor, PRESS[step.appears], where);
    } else if (step.anchor === "schedules.kind") {
      await press(page, step.anchor, undefined, where);
      await page.getByRole("menuitem", { name: /^(Offer|عرض)$/ }).click();
    }
    else await press(page, step.shot?.ring ?? step.anchor, PRESS[step.appears], where);
    if (step.fresh) await rows.nth(before).waitFor({ state: "attached" });
    else await findMarked(page, step.appears, where);
    return;
  }
  if (step.kind === "tap") {
    if (step.anchor === "offers.products" || step.anchor === "schedules.offer" || step.anchor === "collaborators.access") return choose(page, step.anchor, where);
    // The offer sheet's Save works only once a kind of offer is chosen: pick percent off and give it a number.
    if (step.anchor === "catalog.offer") {
      await page.locator('[data-help="catalog.offer"]').getByRole("radio").nth(1).click();
      return page.locator('[data-help="catalog.offer.amount"]').fill("20");
    }
    if (step.next && step.anchor !== "part.see") return;
    return press(page, step.on ?? step.anchor, undefined, where);
  }
  // The preview's own bar (move a part) is not in the app's markup.
  if (step.anchor === "page.toolbar") await (await part(page, preview, "page.toolbar.down", where)).evaluate((node) => node.click());
  else await press(page, step.shot?.ring ?? step.anchor, PRESS_DONE[step.anchor], where);
  const said = SUCCESS.map((state) => `[data-help="${step.anchor}"][data-help-state="${state}"],[data-help-report="${step.anchor}"][data-help-state="${state}"]`).join(",");
  await page.locator(said).first().waitFor({ state: "attached" })
    .catch(() => { throw new Error(`help-shots: ${where}: ${step.anchor} never said it was saved or published`); });
}

/**
 * Takes the pictures `wanted` (step index to name) from one lesson. `shoot(name, element, options)` takes one; `preview`
 * holds the app's own table of the Pages preview's parts.
 */
export async function walk(shoot, page, { lesson, wanted, locale, preview }) {
  const last = Math.max(...wanted.keys());
  await goTo(page, "overview");
  for (const [index, step] of lesson.steps.slice(0, last + 1).entries()) {
    const where = `lesson ${lesson.id}, step ${index + 1} (${locale})`;
    const onPages = step.screen === "pages";
    const size = onPages ? TALL : PHONE;
    if (page.viewportSize().height !== size.height) { await page.setViewportSize(size); await settle(page); }
    const ringName = step.shot?.ring ?? step.anchor;
    // The way to the step's own control, as the lesson leads there: first the list on Pages its row is in.
    const list = preview.lists[step.via?.anchor ?? ringName] ?? preview.lists[ringName];
    if (onPages && list && !(await shown(page, ringName)) && await shown(page, list)) { await press(page, list, undefined, where); await settle(page); }
    if (ringName.startsWith("nav.")) await reveal(page, ringName, where);
    else if (step.via && !step.via.over && !ringName.startsWith("page.") && !(await shown(page, ringName))) {
      if (step.via.anchor.startsWith("page.")) await tapPart(page, preview, step.via.anchor, where);
      else await press(page, step.via.anchor, undefined, where);
    } else if (step.via?.over && await shown(page, step.via.anchor) && wanted.has(index)) {
      await press(page, step.via.anchor, undefined, where);
    }
    const name = wanted.get(index);
    if (step.kind === "fill") {
      const value = step.shot?.value ?? "1";
      await (await input(page, ringName, where)).fill(typeof value === "string" ? value : value[locale]);
      await settle(page);
    }
    if (name) {
      if (ringName.startsWith("page.")) {
        const element = await part(page, preview, ringName, where);
        await shoot(name, null, { where, ring: true, area: ringArea(await partBoxes(page, element)) });
      } else await shoot(name, await findMarked(page, ringName, where), { where, ring: true });
    }
    if (index === last) break;
    await act(page, step, { preview, where });
    await settle(page);
  }
}

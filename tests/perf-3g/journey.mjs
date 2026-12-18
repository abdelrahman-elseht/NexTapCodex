// Ownership: the scripted guest journey of the 3G/weak-CPU review (tests/perf-3g). Walks the customer page the way a
// guest would, top to bottom: Home (logo, contacts, quick actions, Wi-Fi window, rows, services, gallery, FAQ, payment,
// footer), Catalog (chips, search, filter, item window, add to cart, offers), Cart (quantity, edit, swipe, order types,
// details, receipt, order code, sent order). Each touch is one measured row (actions.mjs). Controls the script does not
// name are tapped afterwards by the sweep in customer-3g.spec.mjs, so every control gets a row.

const all = async (locator) => (await locator.count()) ? locator.all() : [];
const text = async (locator) => ((await locator.textContent().catch(() => "")) || "").replace(/\s+/g, " ").trim().slice(0, 40);

export async function homeJourney(page, a) {
  const H = "Home";
  await a.watch("Home at rest after the intro (update tape, rows moving by themselves)", H, 4000);
  await a.tap("Hero logo: open the large logo", H, page.locator(".site-hero-logo-btn"), { maxMs: 10_000 });
  await a.tapAt("Large logo: close by tapping outside", H, 195, 24, { maxMs: 8000 });
  await a.closeAll();
  await a.tap("Add to contacts", H, page.locator(".contacts-btn"));
  for (const [i, qa] of (await all(page.locator("a.qa"))).entries()) {
    const label = (await qa.getAttribute("aria-label")) || `quick action ${i + 1}`;
    await a.tap(`Quick action: ${label}`, H, qa, { maxMs: 9000 });
    if (await page.locator("#wifi-sheet[open]").count()) {
      await a.tap("Wi-Fi window: copy network name", H, page.locator("#wifi-copy-name"));
      await a.tap("Wi-Fi window: copy password", H, page.locator("#wifi-copy-pass"));
      if (await page.locator("#wifi-get:not([disabled])").count()) await a.tap("Wi-Fi window: get / connect", H, page.locator("#wifi-get"), { maxMs: 9000 });
      await a.tap("Wi-Fi window: close (X)", H, page.locator("#wifi-sheet .sheet-close"), { maxMs: 8000 });
    }
    await a.closeAll();
    await page.evaluate(() => scrollTo(0, 0));
    await page.waitForTimeout(800);
  }
  for (const social of await all(page.locator("a.social"))) {
    await a.tap(`Social link: ${(await social.getAttribute("aria-label")) || "social"}`, H, social);
  }
  const rows = [];
  for (const [i, row] of (await all(page.locator("[data-carousel]"))).entries()) {
    rows.push({ row, name: (await text(row.locator("xpath=ancestor::section[1]//h2").first())) || `row ${i + 1}` });
  }
  for (const { row, name } of rows) {
    if (!(await a.prep(row))) { a.missing(`${name} row: swipe to next`, H, "row not visible"); continue; }
    await a.watch(`${name} row: on screen, untouched for 5 s`, H, 5000);
    await a.swipe(`${name} row: swipe to the next card`, H, row, -220);
    await a.swipe(`${name} row: swipe back`, H, row, 220);
    await a.swipe(`${name} row: fast flick across two cards`, H, row, -330, 0, { dragMs: 120 });
  }
  const flips = await all(page.locator(".flip-hit"));
  if (flips.length) {
    await a.tap("Services: flip a card to its details", H, flips[0], { maxMs: 8000 });
    await a.tap("Services: Book now on the flipped card", H, page.locator(".flip-cta").first());
    await a.tap("Services: flip the card back", H, flips[0], { maxMs: 8000 });
  }
  if (await page.locator(".gallery-card").count()) {
    await a.tap("Gallery: open a photo", H, page.locator(".gallery-card").first(), { maxMs: 10_000 });
    if (await page.locator("#gallery-view[open]").count()) {
      await a.swipe("Gallery window: swipe to the next photo", H, page.locator("#gallery-view"), -220);
      await a.tap("Gallery window: close (X)", H, page.locator("#gallery-view .sheet-close"), { maxMs: 8000 });
    }
    await a.closeAll();
  }
  for (const [i, q] of (await all(page.locator(".faq-q"))).entries()) {
    await a.tap(`FAQ: open question ${i + 1}`, H, q, { maxMs: 8000 });
  }
  if (await page.locator(".faq-q").count()) await a.tap("FAQ: close question 1", H, page.locator(".faq-q").first(), { maxMs: 8000 });
  if (await page.locator("button.pay").count()) {
    await a.tap("Payment: open Vodafone Cash window", H, page.locator("button.pay").first(), { maxMs: 10_000 });
    if (await page.locator("#vf-sheet[open]").count()) {
      await a.type("Vodafone Cash window: type amount 150", H, page.locator("#vf-amount"), "150");
      await a.tap("Vodafone Cash window: copy code", H, page.locator("#vf-copy"));
      await a.tap("Vodafone Cash window: dial", H, page.locator("#vf-dial"));
      await a.tap("Vodafone Cash window: close (X)", H, page.locator("#vf-sheet .sheet-close"), { maxMs: 8000 });
    }
    await a.closeAll();
  }
  await page.evaluate(() => scrollTo(0, 0));
  await page.waitForTimeout(1000);
  await a.scroll("Scroll Home from top towards the footer (1)", H, 2500);
  await a.scroll("Scroll Home towards the footer (2)", H, 2500);
  await a.scroll("Scroll Home to the footer (3, footer reveal)", H, 3000);
  for (const link of (await all(page.locator("a.footer-action, a.footer-social"))).slice(0, 6)) {
    await a.tap(`Footer: ${(await link.getAttribute("aria-label")) || (await text(link)) || "link"}`, H, link);
  }
  await a.tap("Home tab while on Home: back to top", H, page.locator('.tabbar .tab[data-index="0"]'), { maxMs: 10_000 });
}

export async function catalogJourney(page, a) {
  const C = "Catalog";
  await a.tap("Tab: Home to Catalog", "Tabs", page.locator('.tabbar .tab[data-index="1"]'), { maxMs: 12_000 });
  await a.scroll("Scroll the catalog down", C, 2000);
  await a.scroll("Scroll the catalog back up", C, -2000);
  await page.evaluate(() => scrollTo(0, 0));
  const chips = await all(page.locator("#chips .chip"));
  for (const chip of chips.slice(1, 9)) await a.tap(`Category chip: ${await text(chip)}`, C, chip, { maxMs: 10_000 });
  if (chips.length) await a.tap(`Category chip back to: ${await text(chips[0])}`, C, chips[0], { maxMs: 10_000 });
  await a.tap("SEE MORE", C, page.locator("#page-catalog .see-more").first(), { maxMs: 10_000 });
  await page.evaluate(() => scrollTo(0, 0));
  await a.tap("Search: tap the field", C, page.locator("#search"));
  await a.type("Search: type 'latte'", C, page.locator("#search"), "latte");
  await a.step("Search: clear the text", C, async () => { await page.keyboard.press("Control+A"); await page.keyboard.press("Backspace"); }, { kind: "typing" });
  await page.keyboard.press("Escape").catch(() => {});
  await page.locator("#search").evaluate((el) => el.blur()).catch(() => {});
  await page.waitForTimeout(800);
  await a.tap("Filters: open", C, page.locator(".filter-btn"), { maxMs: 10_000 });
  if (await page.locator("#filter-sheet[open]").count()) {
    await a.swipe("Filters: drag the price slider", C, page.locator("#filter-price"), -120);
    await a.tap("Filters: Clear", C, page.locator("#filter-clear"));
    await a.tap("Filters: Apply (closes)", C, page.locator("#filter-apply"), { maxMs: 10_000 });
  }
  await a.closeAll();
  await page.evaluate(() => scrollTo(0, 0));
  const photos = page.locator("#page-catalog .product-photo");
  await a.tap("Item card: open the item window", C, photos.first(), { maxMs: 12_000 });
  if (await page.locator("#item-sheet[open]").count()) {
    await a.tap("Item window: pick an option", C, page.locator('.sheet .sel-row[role="radio"][aria-checked="false"]:not([aria-disabled="true"])'));
    await a.tap("Item window: tick an add-on", C, page.locator('.sheet .sel-row[role="checkbox"]:not([aria-disabled="true"])'));
    await a.tap("Item window: quantity +", C, page.locator("#qty-plus"));
    await a.tap("Item window: quantity -", C, page.locator("#qty-minus"));
    await a.swipe("Item window: scroll its content", C, page.locator("#item-sheet .sheet"), 0, -300);
    await a.tap("Item window: Add to cart (photo flies to the cart)", C, page.locator(".sheet .add-cart"), { maxMs: 10_000 });
    await a.tap("Item window: close (X)", C, page.locator("#sheet-close"), { maxMs: 10_000 });
  }
  await a.closeAll();
  await a.tap("Item card: open a second item", C, photos.nth(1), { maxMs: 12_000 });
  if (await page.locator("#item-sheet[open]").count()) {
    await a.tap("Item window: Add to cart (second item)", C, page.locator(".sheet .add-cart"), { maxMs: 10_000 });
    await a.tapAt("Item window: close by tapping outside", C, 195, 20, { maxMs: 10_000 });
  }
  await a.closeAll();
  await a.tap("Item card '+' button", C, page.locator("#page-catalog .product-add:not(.product-sold)").nth(2), { maxMs: 10_000 });
  await a.closeAll();
  await page.evaluate(() => scrollTo(0, 0));
  const offers = page.locator("#offers");
  if (await offers.count()) {
    await a.swipe("Offers row: swipe", C, offers, -220);
    await a.tap("Offer card: tap its button", C, page.locator(".offer-cta").first(), { maxMs: 10_000 });
    await a.closeAll();
  }
}

// The catalog part leaves the cart empty when the items it opens have required options ("Pick your options" stays disabled), so
// the Cart rows would all be "not found". This puts one item in the cart first: open items until one can be added, choosing the
// first enabled choice in every option group (set-up taps, not measured; the Add tap is a measured row).
async function ensureCartItem(page, a) {
  await a.closeAll();
  await a.goTab(1);
  await page.evaluate(() => scrollTo(0, 0));
  const photos = page.locator("#page-catalog .product-photo");
  const total = Math.min(await photos.count(), 8);
  for (let i = 0; i < total; i += 1) {
    await photos.nth(i).tap({ timeout: 8000 }).catch(() => {});
    if (!(await page.locator("#item-sheet[open]").count())) continue;
    const groups = await page.locator("#item-sheet .sel-row[role=radio]").evaluateAll((rows) => [...new Set(rows.map((r) => r.parentElement))].map((p) => [...rows].indexOf([...p.children].find((c) => c.getAttribute("role") === "radio" && c.getAttribute("aria-disabled") !== "true") || null)));
    const rows = page.locator("#item-sheet .sel-row[role=radio]");
    for (const at of groups) if (at >= 0) await rows.nth(at).tap({ timeout: 5000 }).catch(() => {});
    if (await page.locator("#add-cart:not([disabled])").count()) {
      await a.tap("Cart set-up: Add to cart (item with its options chosen)", "Catalog", page.locator("#add-cart"), { maxMs: 10_000 });
      await page.waitForTimeout(1500);
      await a.closeAll();
      return;
    }
    await a.closeAll();
  }
}

export async function cartJourney(page, a) {
  const K = "Cart";
  await ensureCartItem(page, a);
  await a.tap("Tab: Catalog to Cart", "Tabs", page.locator('.tabbar .tab[data-index="2"]'), { maxMs: 12_000 });
  await a.tap("Cart: quantity +", K, page.locator('.cart-qty-btn[data-step="1"]'));
  await a.tap("Cart: quantity -", K, page.locator('.cart-qty-btn[data-step="-1"]:not([disabled])'));
  await a.tap("Cart: Edit an item (opens its window)", K, page.locator(".cart-act[data-edit]"), { maxMs: 10_000 });
  await a.closeAll();
  const items = page.locator(".cart-item");
  if ((await items.count()) > 1) {
    await a.swipe("Cart: swipe a row left (delete shows)", K, items.last(), -140);
    await a.tap("Cart: delete the swiped row", K, page.locator(".cart-swipe-del").last(), { maxMs: 8000 });
  }
  const segs = await all(page.locator(".cart-seg"));
  for (const seg of segs) {
    const label = await text(seg);
    await a.tap(`Order type: ${label}`, K, seg, { maxMs: 10_000 });
    const field = async (sel, name, value) => { if (await page.locator(sel).first().isVisible().catch(() => false)) await a.type(`${label}: ${name}`, K, page.locator(sel).first(), value); };
    await field("#cart-address", "type the address", "12 Nile St");
    await field("#cart-building", "type building / floor", "5");
    await field("#cart-phone", "type the WhatsApp number", "01001234567");
    await field("#cart-name", "type the name", "Guest");
    if (await page.locator("#cart-pickup").isVisible().catch(() => false)) {
      await a.tap(`${label}: tap the pickup time box`, K, page.locator("#cart-pickup"));
      await page.locator("#cart-pickup").evaluate((el) => { el.value = el.min; el.dispatchEvent(new Event("input", { bubbles: true })); el.dispatchEvent(new Event("change", { bubbles: true })); }).catch(() => {});
    }
    await field("#table-number", "type the table number", "7");
  }
  await a.type("Cart: special instructions", K, page.locator("#cart-note-text"), "No sugar please");
  await page.locator("#cart-note-text").evaluate((el) => el.blur()).catch(() => {});
  if (segs.length) await a.tap(`Order type back to: ${await text(segs[0])}`, K, segs[0], { maxMs: 10_000 });
  await a.closeAll();
  if (await page.locator(".cart-group:not([hidden])").count()) {
    await a.tap("Cart: group order (opens the friends window)", K, page.locator(".cart-group"), { maxMs: 12_000 });
    await a.tap("Group window: show my code", K, page.locator('[data-gc="show"]'), { maxMs: 12_000 });
    await a.tap("Group window: close", K, page.locator('[data-gc="close"]'), { maxMs: 8000 });
    await a.closeAll();
  }
  await a.tap("Cart: Confirm (receipt prints)", K, page.locator(".cart-confirm:not(.cart-browse)"), { maxMs: 14_000 });
  if (await page.locator(".cf-overlay").isVisible().catch(() => false)) {
    await a.tap("Receipt: Order code (QR draws)", K, page.locator("[data-cf-code]"), { maxMs: 12_000 });
    await a.closeAll();
    if (await page.locator(".cf-overlay").isVisible().catch(() => false)) await a.tap("Receipt: Cancel", K, page.locator("[data-cf-cancel]"), { maxMs: 8000 });
    await a.closeAll();
    await a.tap("Cart: Confirm again", K, page.locator(".cart-confirm:not(.cart-browse)"), { maxMs: 14_000 });
    await a.watch("Receipt: countdown running to WhatsApp", K, 7000);
    if (await page.locator(".cf-done").isVisible().catch(() => false)) await a.tap("Receipt: Done / Open WhatsApp", K, page.locator(".cf-done"), { maxMs: 10_000 });
  }
  await a.closeAll();
  if (await page.locator("[data-sent]").count()) {
    await a.tap("Sent order card: Check", K, page.locator('[data-sent="check"]'), { maxMs: 12_000 });
    await a.tap("Sent order card: Order code", K, page.locator('[data-sent="code"]'), { maxMs: 12_000 });
    await a.closeAll();
    await a.tap("Sent order card: Cancel order (first tap)", K, page.locator('[data-sent="drop"]'), { maxMs: 8000 });
    await a.tap("Sent order card: Cancel order (second tap)", K, page.locator('[data-sent="drop"]'), { maxMs: 12_000 });
  }
  await a.tap("Cart: Browse menu (empty cart)", K, page.locator(".cart-browse"), { maxMs: 12_000 });
  await a.tap("Tab: to Home", "Tabs", page.locator('.tabbar .tab[data-index="0"]'), { maxMs: 12_000 });
}

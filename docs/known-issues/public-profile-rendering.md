# Public profile rendering and runtime issues

Parent: [known issues index](INDEX.md). Covers the public profile page, catalog, cart and receipt runtime in `workers/phase1-foundation/public/profile-assets/`.

## Item window unstyled on the profile page

- Symptom: the catalog item window opened from the profile page (and the cart Edit window) had a transparent surface and its content drew over the page. The same window looked correct on the standalone `/catalog` page.
- Cause: design tokens such as `--white` are defined on `.page` in `components/base.css`. `profile.js` appended item windows to `document.body`, outside `.page`, so `var(--white)` and the other tokens resolved to nothing.
- Fix: append item windows to `catalogPanel.closest(".page") || document.body`.

## Arabic money shown with reversed digits

- Symptom: in Arabic, prices read backwards (for example `02.4` for 4.20 EGP and `97.4` for 4.79 EGP) in cart lines, the order summary and the item window total.
- Cause: `flow-number` reels inherit `dir="rtl"` from the page, which reverses the digit column order.
- Fix: `:host` in `components/flow-number.js` sets `direction: ltr; unicode-bidi: isolate`.

## Preloader skipped on slow loads

- Symptom: on a page whose document or stylesheet took about 2 s, the intro did not play; it disappeared as soon as the stylesheet arrived.
- Cause: `components/preloader.js` measured the fast-load window from when the script ran, not from navigation start. A slow stylesheet delayed the script, so the page looked fast. The element also showed unstyled before the script decided to play.
- Fix: the fast-load check uses `performance.now()` (from navigation start), and `renderPreloader` starts with `hidden`, which `preloader.js` clears once the intro is going to play.

## Cart Edit label reverted to "Add to cart"

- Symptom: opening a cart line with Edit within 1.4 s of adding the same product showed "Add to cart" instead of "Save", and saving still worked.
- Cause: `flashAdded` restores the add label with a 1.4 s timer; that timer fired after `openLineEditor` had set "Save".
- Fix: `openLineEditor` clears the pending add-flash timer before it sets the label.

## Receipt subtitle joined hero text

- Symptom: the receipt subtitle read "Queen Street WestOpen now until 5:00 PM4.9".
- Cause: the receipt payload took the text of the whole `.pt-meta` list.
- Fix: the payload uses the first `.pt-meta-item` (the location).

## Published catalog tab shows "[object Promise]"

- Symptom: on a published page with no published menu, the Catalog tab showed the text "[object Promise]" and no products. The same happened in the editor preview when the draft had no products.
- Cause: the previous public catalog loader declared `emptyCatalog()` as `async`, so it returned a Promise. The loader passed it straight to `content.replaceChildren(...)`, which stringified it.
- Fix: the prototype catalog loader uses a synchronous empty state; its catalog data and rendering are covered by the prototype site tests.

## Cart lines overlapped on the live page, and the order-type pill never painted

- **Symptom:** on the published page, long product names ran under the price, option text overflowed the card, and Edit/Remove ran past the card edge. Pickup was selected but no segment showed the selected state.
- **Verified cause:** the previous public runtime appended the quantity and action row beside the text instead of inside the info column, so the card's flex row overflowed. The pill was measured while the cart panel was hidden, so it got zero size and was never re-measured; `is-ready` had already removed the static highlight.
- **Solution:** the action row sits inside the info column, the name and options clamp to two lines, the price keeps its own column, and the photo is absolutely positioned so the card keeps its 101 px height at 390 px. `select-pill.js` re-places a pill once its track has a size (ResizeObserver).
- **Regression guard:** `tests/ui/public/public-journeys.test.ts` checks the item-window total; the cart layout and pill were verified in Chromium at 390 px and 320 px (not yet an automated test).

## Owner preview shifted sideways after saving an editor window

- **Symptom:** after saving and reloading an editor window, the preview iframe could report `scrollX === 390`, moving fixed editor pills off the 390 px canvas.
- **Cause:** browser scroll restoration could retain a horizontal offset while the prototype canvas temporarily widened during a dialog morph; preview reload restored vertical scroll but did not disable history restoration.
- **Fix:** disable history scroll restoration in the editor-only bridge and explicitly restore the preview with horizontal position zero.
- **Regression guard:** `tests/ui/owner/live-editor-contract.test.ts`; verified in Chromium at the owner test business.

## WhatsApp inquiry rejected for products with options, and no receipt

- **Symptom:** pressing "Prepare WhatsApp inquiry" with an item that has options (for example Milk: Oat) showed "Review changed items" and never opened the receipt. For Pickup and Delivery, the receipt's automatic redirect replaced the page, so the receipt was lost whenever WhatsApp was blocked or the user came back.
- **Verified cause:** the previous cart validity check compared option `name` values, but products carried `title`, so every line with options failed. The receipt then redirected the whole page with `location.href`.
- **Solution:** the check reads the option title (`optionName`). The receipt opens WhatsApp in a new tab and stays on screen, shows "Your browser blocked the WhatsApp window" when the tab cannot open, and keeps the Open WhatsApp link.
- **Regression guard:** verified in the browser at 390x844 (receipt visible after the countdown, URL unchanged). No automated test covers this flow yet.

## Wi-Fi visitor fields missing from preview and publication

- Symptom: fields configured in the owner Wi-Fi form never appeared on the public page.
- Cause: the form and accepted lead schema live in `wifi_forms`, while preview and publication rendered the stale `profile-view` copy (usually an empty array).
- Fix: owner preview and publication now project enabled, assigned `wifi_forms.fields_json` into the rendered profile. Form fields are no longer written to the profile draft; old draft fields remain readable for compatibility.
- Regression guard: `tests/integration/phase1-wifi-entitlement.test.ts` verifies the publication snapshot and accepted/rejected lead values.
- Follow-up (2026-12-09): fields still did not publish when the owner had turned the form on, because the page's `wifi_leads` assignment (`page_feature_assignments`) was a separate staff switch the owner editor never showed. Product decision: when the business is entitled to Wi-Fi leads, the owner's switch alone decides. `saveOwnerWifiForm` now sets the assignment from `enabled`, and the owner route no longer accepts `assigned`. The staff route still accepts it. Guard: `tests/integration/phase2-contracts/owner/owner-draft-routes.test.ts` reads `assigned: true` after an owner save that does not send it.

## Bundle offer button did not add an order line

- Symptom: GET OFFER displayed a bundle but did not add it to the cart or WhatsApp order.
- Cause: the catalog adapter rendered the bundle title and price but dropped its fixed-price cart identity, and the offer button had no cart handler.
- Fix: bundle cards retain their fixed price and a stable per-publication synthetic cart product id; the button adds one line at that price, which existing cart and WhatsApp code validates and serializes.
- Regression guard: `tests/unit/site-catalog-data.test.ts` and `tests/unit/site-cart-order.test.ts`.

## Wi-Fi QR code did not scan

- Symptom: the Wi-Fi QR on the customer page, once the swarm settled, did not decode in OpenCV at 1x, 2x or 3x, with or without the centre logo. A plain QR with the same Wi-Fi string decoded.
- Cause: the settled frame of the vendored gold swarm drew finder eyes with two-module rounded outer corners (`const rr = cell * 2` in `gold-qr-swarm.js`, `buildLayout`), and the corner modules fell outside the finder shape. Separately, the swarm sets the canvas width back to its CSS size after sizing the store, so on a 3x phone the drawing overflowed (fixed in `windows.js`).
- Fix: the vendored build uses square finder eyes (`rr = 0`, ring radius clamped at 0). The owner browser generates the code once per saved network as an SVG (`wifi.qrSvg`), published as its own file (`.../wifi-qr/<sha256>.svg`) and loaded after first paint. Pages without a stored code draw the code as before, on the same padded box. The SVG was decoded by OpenCV (QRCodeDetector and QRCodeDetectorAruco) at 176 and 384 CSS px, DPR 1/2/3: 18 of 18 cases pass (evidence: E:/nextap-tmp/fix/qr1/evidence/decode-svg.txt).
- Evidence: decode tables in the QR work folder (`E:/nextap-tmp/fix/qr1/evidence/`, not kept in the repo).

## Published page CSS and JS not saved offline

- Symptom: a page published by the Worker linked `site.css`, `shell.js` and the other site files by fixed names. The service worker saves only content-hashed names for offline use, so those files were not saved, and a deploy changed them under pages published earlier.
- Cause: `render-site-page.ts` writes fixed names, and only the static export fingerprinted them.
- Fix: `publishPage` runs `fingerprintSitePage` (`domain/publication-site-assets.ts`), which renames CSS, JS, fonts and icons to `<name>.<16 hex>.<ext>`, rewrites `url()` inside stylesheets, adds the `nextap-asset-map` list for `lazy-loader.js`, and stores each file once under `profile-assets/site/` in `PUBLIC_OUTPUT`, never overwriting it. Photos keep plain names because `catalog.js` and `morph-dialog.js` match markup photos to page data by address. The plain files stay deployed, so pages published earlier still work. `lazy-loader.js` also preloaded the plain `site-overlay.css` while it loaded the hashed one; it now preloads the hashed one only.
- Dec 12: the static host now exists (`domain/public-static-host.ts`), and locally `/b/<slug>` serves the same R2 copy, so `sw-register.js` registers there. The service worker now fetches hashed files and photos with the normal HTTP cache, so a first visit downloads each file once instead of twice.
- Open: offline is still not checked in a browser (no browser in the build container); check `/b/synthetic-profile` on a phone. Old-version cleanup must keep the site files a kept version lists in its manifest.

## Bundle offer showed its English title on the Arabic page

- Symptom: a bundle offer written in English ("Morning duo") showed the same English title and description on the Arabic page and the page's Arabic second-language copy.
- Cause: an offer held one title and one description in the page's own language; there was no Arabic field in the owner's offer form, the saved offer, or the published offer.
- Fix: optional `titleAr` and `descriptionAr` on a bundle offer (owner form `offers-editor.tsx`, validated in `domain/schedule-offers.ts` with the English limits, kept through `schedule-effects.ts` into the published offer). `siteCatalogData` picks the Arabic text on an Arabic render and the page's own text when the Arabic is empty, so the page's scripts still read one `title` and `description`. Offers are not part of the profile `i18n` blocks or the Translate panel, so this does not duplicate that mechanism.
- Open: a server-priced order line still names the bundle by its main title (`domain/order-pricing.ts`); the Arabic title is not used there.

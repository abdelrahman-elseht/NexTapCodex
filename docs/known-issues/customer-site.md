# Customer site (demo) issues

Parent: [known issues index](INDEX.md). Covers the customer page served from `workers/phase1-foundation/public/profile-assets/site/` and its server markup in `src/profile-ui/site/`. Every entry here was hit on an iPhone during the December 2026 demo rounds and is fixed. Causes were found by reading the code; no device trace was possible in the agent workspace.

## Photos blank or blinking on a category switch

- Symptom: after tapping or swiping to another category, a card showed its glass and text but no photo for a moment, or until the photo arrived (for example Iced caramel latte under Cold drinks). It came back several times.
- Causes, in the order they were found:
  1. Card photos used `decoding="async"`. Safari paints an already loaded async photo blank when its card is unhidden, and the frozen copy of the old list (`startWipe` uses `cloneNode`) is made of new `<img>` elements that paint blank the same way.
  2. Native `loading="lazy"` never starts a photo in a hidden card (another category, or behind SEE MORE), and iOS Safari does not start lazy photos on the catalog page while it is parked off screen beside the stage.
  3. On Dec 11 the idle "load everything" step was replaced by an IntersectionObserver that loads a card only as it nears the screen (to save the connection on slow lines). A hidden card never intersects, so other categories' photos loaded only when the switch unhid them.
- Fix: `steady()` in `catalog.js` sets `decoding="sync"` on the photos on screen before the old list is copied and on every card unhidden after the first render. `warmPhoto` makes a shown card's photo eager. Once the page has loaded and the browser is idle, `warmAll` makes every catalog card and offer photo eager at low priority and decodes it (`ready()`), then warms the item window photos. A finger on a chip starts that category's photos before the tap lands.
- Tried and removed: canvas copies of the on-screen photos and waiting up to 150 ms for decoding before the push. Both stopped the blink but made every switch feel slow.
- Keep: no photo a visitor can reach by a switch may depend on lazy loading or on coming near the screen. A change to photo loading must keep `warmAll` (or an equal step) for hidden cards.

## Offer text vanished while swiping the offers

- Symptom: while the offers row moved, a card showed only its photo, shade and deal badge; the title, details, price and GET OFFER button were gone until the row settled. It came back on Dec 11 after being fixed that morning.
- Cause: iOS Safari sometimes paints the text under the blurred glass while the card moves. The first fix gives `.offer-body` its own layer with `z-index: 1` and `transform: translate3d(-50%, 0, 0)`. On Dec 11 the demo started serving minified CSS, and the minifier (lightningcss) rewrote `translate3d(-50%, 0, 0)` to the 2D `translate(-50%)`, which drops the layer, and removed `-webkit-backdrop-filter`. The source file was still right.
- Fix: `scripts/build-site-assets.mjs` minifies CSS with esbuild, which keeps both. The customer-view check `minify-keeps-ios-fixes` fails when the minified CSS has fewer 3D transforms or `-webkit-` properties than the source.
- Keep: check the served (minified) CSS, not only the source, when an iOS paint fix depends on a 3D transform or a prefixed property. Do not switch the CSS minifier without that check passing.

## Published test page looked unlike the demo

- Symptom: the published page at `/local/live/b/synthetic-profile` showed "Synthetic Studio", a large "Synthetic Profile" title, no cover photo, a broken-image mark and a darker band across the lower hero, while `/local/preview/site` showed Northside Coffee.
- Cause: both pages use the same template and files. The preview renders the built-in Northside demo content (`demo-fixtures.ts`, `site-data-fixture.ts`); a published page renders what is saved for that page (its profile section, brand settings and published catalog). The local seed (`tests/fixtures/phase1-d1/seed.sql`) creates the synthetic test business with no profile, so what it shows is whatever was saved for it. With no cover photo, the hero still drew the cover image with an empty `src` (a broken-image mark on iOS Safari) and its tint (the darker band).
- Fix: a page without a cover photo gets no cover box, and section photos with no file draw no image (`site-profile-top.ts`, `site-profile-bands.ts`).
- Demo setup (Dec 11, owner's choice): `npm run dev:staff` sets `LOCAL_DEMO_PAGE_SLUG=synthetic-profile`, and `/local/live/b/synthetic-profile` then renders the Northside demo content with that slug as its pager target, while it stays a real published page (pager orders, offline). The page's saved content is untouched; the owner app's edits to it show there again once the variable is removed from `scripts/dev-local-app.mjs`. Local only: the route serves nothing outside `APP_ENV=local`.
- Keep: a published page looks like the demo only when the same content is saved for it. Test every band with missing photos and text, since real businesses start sparse.

## Lag when switching categories or tabs

- Symptom: the category push and the tab slide stuttered on iPhone.
- Cause: pages slid with 2D `translateX` and no layer; the navbar SVG re-blurred two drop shadows each frame; pages toggled `visibility`, so their layers were rebuilt on the first frame; each switch cloned the whole catalog; several reads of layout came right after writes; a variable list height was animated each frame; toggling the cards' backdrop blur during the push rebuilt every card's blur layer.
- Fix: `translate3d` with `will-change` on pages, bar and badge; pages stay visible off screen and turn `inert`; only on-screen sections are copied for the push; reads come before writes; the list takes its new height once, at the end; the blur stays on. IntersectionObserver work that would run mid slide waits for `afterSlide`.
- Keep: no per-frame layout reads, no class toggles on many glass cards during a motion.

## + button blinked on a tab switch

- Cause: the + icon was an `<img>` rebuilt on each render (a decode gap) and had no layer of its own under the glass.
- Fix: inline SVG with `will-change`.

## Intro cut short or touches blocked at its end

- Symptom: on a slow load the intro did not play, or the page ignored taps until the intro had fully gone.
- Cause: the fast-load check measured from when the script ran, not from navigation start; `#preloader` caught touches until 6 s although the panels opened at 4.48 s; catalog work started at the reveal.
- Fix: fast-load check from `performance.now()`; `pointer-events: none` at 4480 ms; idle groups run 1.2 s into the intro, behind the panels. A returning visit replays the intro when `site.css` has not applied 500 ms after the gate (`REPLAY_AFTER`).

## White or jumping refresh

- Cause: `html` was white before `site.css`; the deferred `shell.js` set `.app` zoom and size after the first paint; fonts swapped in late; the footer was filled by the lazy `cart.js`.
- Fix: the gate paints the page colour; an inline fit script runs inside `.app`; the first-view fonts block briefly; the footer fill moved to `shell.js`.

## Gallery photo disappeared when tapped

- Symptom: tapping a gallery photo opened an empty viewer and the photo vanished from the gallery.
- Cause: the shared photo viewer opened on photos that had not been drawn yet, and the tapped photo was hidden for the flight.
- Fix: `morph-dialog.js` opens the viewer only on a drawn photo and keeps the tapped photo visible in its window.

## Gallery extra photos loaded late on slow lines

- Cause: `carousel.js` skipped the gallery warm-up when the connection reported `2g`, and Chrome's slow-3G profile reports `2g`. Its observer also watched the wrong box (the dialog sits inside the gallery section).
- Fix: only Save-Data skips the warm-up; the observer watches the gallery section with a 100% margin below.

## Item window photo jumped in size or came late

- Cause: the window loaded a different file (1x) from the card (2x on a phone), and the flying copy was swapped for the window photo without a crossfade.
- Fix: the window reuses the card's loaded photo or the warmed window photo; the flying copy crossfades into it; a late photo fades in.

## Quantity slider hid the size options

- Cause: the slider made the sticky `.sheet-foot` (`bottom: -16px`) taller, and the foot covers the options under it.
- Fix: the slider was removed. A tap on the quantity number turns it into a small number field (`editQty` in `catalog.js`, used by the item window and the cart), 1 to 99.
- Keep: anything added to `.sheet-foot` changes how much of the options it covers.

## Offers autoplay waited 7 seconds after a swipe

- Cause: the carousel resumed 4 s after the finger lifted, then waited its usual 3 s.
- Fix: a finger on the row holds it; on release it resumes at once, so the next move comes 3 s later.

## An extra font file downloaded on first view

- Cause: the basic Latin subsets left out U+2212 (the minus in the deal badge "−20%") and the thin spaces, so the browser fetched the full Poppins file for one character.
- Fix: the basic subsets include U+2009-200A, U+2011 and U+2212. When text with a new symbol is added to the first view, check that its character is in the `*-basic-*.woff2` subsets.

## Tax ignored a flat service fee

- Cause: tax was worked out on the subtotal only when the service fee was a flat amount.
- Fix: `domain/order-charges.ts` and `profile-cart-routing.js` tax the subtotal plus the service fee in both modes. The demo uses a 12% service fee.

## Category photos blank on first view (iOS lazy loading)

- Cause: native lazy loading skips cards that are unhidden or slide in from the side on iOS Safari.
- Fix: `warmPhoto`/`warmCategory` in `catalog.js` and the `nearRows` observer in `carousel.js`. See also the category switch entry above.

## Category swipe replayed the push on release

- Cause: the drag painted the push but did not store how far it had gone, so the release restarted it from the start.
- Fix: the drag stores its progress and `runWipe` eases out from there, at a speed taken from the flick.

## Chip showed an empty pill while held

- Cause: the light-press `:active` scale on `.chip` made a new stacking context, so the photo and label went under the pill.
- Fix: chips are left out of the light press.

## Thin photo line at the bottom edge of offer cards

- Cause: Safari draws the glass blur layer without its gradient on the last two device pixels, so raw photo showed there.
- Fix: the glass ends 3 px early, a strip in the page colour covers the edge, and the offer photo is masked away from the edges.

## Footer reveal replayed during tab slides

- Cause: the footer's IntersectionObserver fired mid slide as pages crossed the screen.
- Fix: observer work that lands during a slide waits until it ends (`afterSlide` in `shell.js`).

## FAQ answer opened with a few big jumps, then smoothly

- Cause: opening or closing an answer animated the answer slot (`grid-template-rows`) and the FAQ section's height, so the tall, zoomed page was laid out again on every frame, and each step wrote a class and a custom property on `<html>`, which restyled the whole document. On a phone a frame took longer than its slot, so the fast start of the ease showed as jumps and only the slow end looked smooth.
- Fix: on the bound page the new layout is applied once and `faq.js` glides the questions and sections below from their old place with a transform (FLIP), uncovering the answer with a clip on the same curve; a closing answer fades first. Nothing is written on `<html>`. The raw prototype page keeps its CSS transitions.

## Thin line above Safari's toolbar after switching apps (iPhone)

- Cause: coming back to Safari 26 from another app, the page could get a new height with no resize event, so the bottom bar sat off the screen's real bottom and its lower edge and shadow showed as a thin line over the brand colour below it (owner's screenshot, Dec 11).
- Fix: `shell.js` fits the page again on `pageshow` and when the page becomes visible, and once more 300 ms later as Safari's bars settle. In `site.css`, `.tabbar::after` is a strip in the bar's colour that starts 1 px inside the bar's solid bottom and runs 120 px below it, so the edge and any gap are covered wherever the bar sits. Not yet confirmed on the owner's iPhone.

## iPhone gave no tap from iOS 26.5

- Cause: iOS has no vibrate for web pages, and from iOS 26.5 Safari ticks only when a real tap lands on a switch or its label; a label clicked from script stays silent.
- Fix: on phones without `navigator.vibrate`, `catalog.js` puts a clear `.tap-hit` label with a hidden switch inside every control in its `TAPS` list (Add to cart, Copy, Place order / Call waiter, item choices, + and −, the delivery/pickup/on-site switch). The tap stops at the label and the switch's change clicks the control, so handlers still see the control as the target and get one click. One body MutationObserver (once per frame) labels new or re-rendered controls; a disabled or aria-disabled control's label takes no tap. Android vibrates on a real click of those controls (held + and − repeat silently), with one tap per 120 ms at most. The owner app uses `apps/owner/haptic.tsx` the same way on Connect this device. Don't swap these controls' children out in a way the observer can't see.

## Quantity hard to tap in the cart, and hidden by the iPhone keyboard

- Cause: the + and - buttons' wider touch areas (their `::before` and, on iPhone, the `.tap-hit` label) spilled over most of the 25px count, so a tap on it often counted instead of opening the field. In the item window the number pad, its Done bar and Safari's address pill covered the quantity row while typing.
- Fix: the count sits above those areas (`z-index: 2` inside an isolated `.stepper` / `.cart-qty`) with its own touch area 11px up and down. When a `.qty-input` gets focus on a touch screen, `shell.js` slides the item window (or the page, in the cart) up with the `translate` property until the field ends at 42% of the screen height, before the keyboard opens. The first try measured against `visualViewport` with 56px of room and left the field under Safari's pill on iOS 26 (Dec 12), so it no longer reads keyboard numbers.
- Page stuck high after the keyboard closed (Dec 12, f7bc724): `editQty` removes the field inside its own `blur` handler, so the `focusout` that should slide the page back never reached the document; the cart stayed lifted and the brand colour filled the lower half. The slide back now listens to `blur` in the capture phase, which runs before that handler and needs no viewport numbers.
- Keep: don't use `translate` on `[data-part="surface"]` or `.app` elsewhere; the lift writes it. Don't move the slide back to `focusout`. A hold on + or - taps each step on Android; iPhone ticks once as the finger lifts (`skipTap` in `catalog.js`).

## Typing the count on an Arabic phone did nothing

- Cause: an Arabic phone's number pad types Arabic-Indic digits (٠-٩), and `editQty`'s field kept only `\d` (0-9), so it emptied and kept the old count.
- Fix: the field turns Arabic-Indic and Persian digits into 0-9 before it drops anything else (`catalog.js` editQty).

## Photo benchmarks said "fine" while the owner saw blank Top picks (benchmark method)

- Symptom (owner, Dec 12, iPhone through the demo tunnel): after a refresh, Top picks cards showed no photo for a moment, and gallery window photos were missing. Two benchmarks reported nothing late.
- Why the benchmarks missed it: the first only checked `img.complete && naturalWidth > 0` (downloaded, not painted). The second screenshotted each photo the moment it entered the viewport and flagged flat clips, but its only "flat" hits were 11-16 px strips of the next card at the screen edge, where the row hides the photo: false alarms. Both ran in Chromium, while the owner uses Safari (WebKit), which decodes and paints photos differently.
- Cause (found Dec 12): the owner tested a phone-sized page in a computer window, where the bottom tab bar can sit below the window. Top picks has no cards in the HTML; `catalog.js` builds them, and after the intro the catalog started on "tab bar visible", else only after the load event (every photo on the page). So the row stayed empty, then showed cards without photos. A phone always shows the tab bar, so phone-sized tests never hit it.
- Fix: `lazy-loader.js` also starts the catalog when the Top picks row is on screen after the intro (reason `visible`); the first visit with the intro is unchanged. `carousel.js` starts the gallery window's extra photos once the page has loaded, not only when the gallery comes near. Not yet confirmed in the owner's browser.
- How to check any photo or loading work: test the owner's real setup too (here: a computer window, repeat visit with the intro skipped), and check that each section has its cards, not only its photos.
- Pixel method: judge what the guest sees. Run in the guest's engine (WebKit for iPhone) as well as Chromium, at 390x844, 3G (400 ms, 1.6 Mbps down), first visit and reload, after the intro ends. Screenshot each photo when at least 60% of it is on screen and compute luminance stddev (below 8 = flat = EMPTY), again 1.5 s later. Ignore edge strips. Network timings, `complete`/`naturalWidth` and API answers are supporting evidence only. Script: `E:\nextap-tmp\bench\paint-check.mjs` (outside the repo).

## Top picks and gallery late on Chrome's "3G" (2 s a request, 400 kbps)

- Benchmark note: Chrome DevTools' "3G" preset is 2000 ms latency and 400 kbps down and up. Earlier benchmarks here called 400 ms and 1.6 Mbps "3G", which is close to Chrome's "Slow 4G", so they passed what the owner saw fail. Use Chrome's exact preset, with 4x CPU, as the reference.
- Cause 1: the page's own deferred scripts (`first-view.js` on the demo; the same scripts by name on published pages) got Chrome's Low priority and queued behind the photos until 11 s, after the intro. They are now `fetchpriority="high"` (`render-site-page.ts` `deferScriptTag`); they arrive by about 6.5 s, and the hero photo is not slower.
- Cause 2: behind the intro, `lazy-loader.js` waited for an idle moment that a running intro on a weak CPU never gives, so the catalog (which builds Top picks) started only after the 4 s idle timeout. It now starts on the 1.2 s timer itself.
- Result on Chrome 3G through the demo tunnel, first visit: Top picks cards 13.4 s to 11.5 s (before the intro ends at 12 s), offer photo 19.5 s to 17.4 s, gallery window filled 24.7 s to 22.8 s. Reload: cards 7.2 s, offer photo 10.9 s.
- Still open: at 400 kbps the photos downloading during the intro fill the line, so the catalog code still takes about 7 s; giving it high priority did not help (tried, reverted). The intro also waits about 3 s for `site.css` (its styles live there). Next: fewer photo bytes during the intro and the intro's own styles in the page.

## First screen not ready at the reveal on Chrome 3G (Dec 12)

- Symptom: on Chrome "3G" with 4x CPU the intro ended on a half-drawn Home: Services photos and the cover came in after the reveal, the gallery band at 14-17 s.
- Cause: the browser found the first screen's files late (stylesheets, fonts, cover, logo, quick-action icons and the first Services photos are only named inside CSS or scripts), and hidden Catalog-tab photos plus the cart and window scripts shared the 400 kbps line during the intro.
- Fix (bb45730): `site-reveal-preloads.ts` puts preload links for those files in the head; Catalog-tab photos and the cart/windows script groups wait for the intro to end; the first gallery card's extra photos start at intro end. Measured through the demo: reveal 6.66 s, Services and cover drawn at the reveal, gallery band ~11.5 s.
- Side effect found after: Catalog opened soon after the intro showed blank chip and card photos for seconds, because `catalog.js` waited up to 6 s for the gallery extras before starting them. Being fixed with a staged photo queue.
- Still open after the queue (4c4d43e): Catalog opened 0.5 s after the intro painted chips and cards about 6.5 s after the tap, the line full with the gallery's extra photos (~93 kB) and the cart scripts. Fix (Dec 12, not yet measured): while the Catalog tab is shown, `catalog.js` takes `src` off the gallery extras still downloading (the request ends, no error event) and puts it back when Home is shown. Keep: carousel.js must read an extra's address with `getAttribute('src')` at retry time, never keep its own copy.

## Gap under the checkout details card after switching order type (Dec 12)

- Symptom: switching On-site / Delivery / Pickup left an empty gap under the details card.
- Cause: `phone.js` grew the animating card to its `scrollHeight`, which for a shrinking card is its current height, so no transition ran and the inline height stayed. `cart.js` also reacted to child `transitionend` events.
- Fix (02b0c88): `phone.js` adds the field's own height; `cart.js` ignores child `transitionend` and clears a height that never animated after 1 s. Verified 6/6 switches (gap 18 px). Owner confirmation pending.

## Arabic page and template review fixes (Dec 15)

- Found by the template mockup review (owner asked "fix them"); built on the demo branch.
- **Arabic first paint:** `site-rtl.css` was a separate render-blocking file in the head, after about 20 preloads; published pages wrote only `site.css` into the page. Now `inlineSiteStylesheet` (`domain/publication-site-assets.ts`) writes `site-rtl.css` into the head in its `<link>`'s place too, also on `/local/preview/site?lang=ar`. The mockup thread measured Arabic first paint 7.8 s, and 2.9 s with the sheet inline (English 2.8 s; 2 s delay, 500 kbps, 4x slower CPU). Left: Arabic is about 0.4 s behind, from Tajawal (two files, about 25.9 KB, against about 17.5 KB of English fonts) and an Arabic page about 19 KB bigger. Guard: `tests/unit/publication-site-assets.test.ts`.
- **Arabic About highlight** filled from the last line up: `site-rtl.css` anchors the ribbon at the right (`background-position: 100% 0`).
- **Arabic ج.م:** the 0.32em raise from Dec 15 is gone since 2026-12-23; see the two entries on Arabic prices and on "ج.م" beside a number. English EGP is unchanged.
- **"You save 2.75 ج.م"** could split over two lines: `.deal-save` no longer wraps.
- **Fixed burgundy in site.css:** the photo and hero tints, the offer panel, the limited badge, the tab bar shadow, the About tint, the resting dots and the confirmed-order steps now use `--primary` (through `color-mix`) or the new tokens `--tint-deep`, `--tint-panel` and `--tint-hero`, which the café palette sets (`site-palette.ts`). The default palette looks the same: each token holds the old value. Left as they were: the two near-neutral photo tints (31 15 20). Guard: `tests/unit/site-profile-body.test.ts`.
- **Tajawal re-cut:** the two faces kept code points for Arabic presentation forms (U+FB50-FDFF, U+FE70-FEFF) that typed text never uses; browsers shape Arabic from the basic letters through the font's init/medi/fina/rlig rules. Re-subset with fontTools `pyftsubset` options: same features, outlines and hinting, every U+0600-06FF and Latin code point kept, ornate parentheses U+FD3E-FD3F kept, name IDs 0-6, no glyph names. 400-500: 12,868 -> 12,168 B; 600-700: 13,012 -> 12,312 B (25,880 -> 24,480, -1.4 KB, -5%). Checked with fontTools: no outline or width changed, every Arabic letter keeps its joining forms; 18 glyphs reachable only from presentation-form code points dropped. `unicode-range` now lists only what the font holds (U+0600-06FF, U+FD3E-FD3F, U+200C-200F, U+0020-007E); text pasted in presentation forms falls back to the system Arabic font. Not done: dropping `kern` would save about 1.6 KB more but changes letter spacing.
- **Arabic page size (checked Dec 15, Northside demo, page HTML without the inlined sheets):** 159.8 KB raw / 32.1 KB Brotli in English, 179.7 KB / 36.4 KB in Arabic. The "19 KB bigger" is uncompressed; compressed it is 4.3 KB. Parts: the Arabic copy map in `nextap-site-data` (`SITE_COPY_AR`, 212 entries, 3.4 KB Brotli; the browser scripts need it for cart, filter and sold-out text; English sends none), Arabic words in the markup taking 2 bytes a letter in UTF-8 (0.55 KB), and the demo fixture's extra Arabic descriptions (0.5 KB; a real café sends the same product data in both languages). Left as is: pruning the map risks English text on Arabic pages (many keys are looked up from data), and swapping its English keys for short ids would save only about 1.6 KB across cart, catalog and window scripts.
- Not checked in a browser here (this machine has no browser); the visual checks go to the next browser test run.

## Guest receipt total differs from the staff card after a price change or sold-out item (Job 8, Dec 16)

- **Symptom:** an item repriced, or marked sold out, while a guest's cart was open: the guest receipt said 72.00 (or 56.00 with the sold-out croissant) and the staff card 76.00 (or 24.00, "Sold out, not in the total"), with no notice to either side. Also: 20 units at 20.05 with a 50% item offer came to 200.60 off, 0.10 over, on both sides; a 45-line cart's waiter code carried only 40 lines; item names were cut at 60 characters in the request.
- **Cause:** the cart prices from the menu embedded when the page loaded; the server (`routes/pager.ts`, `domain/order-pricing.ts` `priceOrder`) prices from the current publication. The request carried no expected total and the 202 no prices, so nothing compared the two. The percentage was rounded per unit and then summed (`order-pricing.ts`, `cart-order.js` `amounts`). `pager-request.js` cut items to 40 and names to 60 (the options' limit; the server takes 80).
- **Fix:** the cart sends `expectTotalMinor`. A priced order whose server total differs, or that has a sold-out, gone or unknown-choice line, gets 409 `prices_changed` with the server's lines and totals; nothing is written to the order book and no phone rings. The cart then takes a fresh idempotency key (the old one wrote nothing; the one-send-a-minute dedupe limit would refuse it), re-prices each line, removes the lines the server cannot take, shows "Prices or items changed. New total {t}. Check your order and tap Confirm again." (Arabic in `site-copy.ts`), and the next Confirm expects the server's total it was shown. A sent priced order's 202 returns `lines` and `totals`, and the receipt shows that total. A request without `expectTotalMinor` (an old cached page) is sent as before. Percentages are rounded once over the discounted units' sum on both sides. `pager-request.js` keeps every line and names up to 80 characters; the cart's Confirm refuses over 40 lines before any body is built, and `group-cart.js` draws no waiter code over 40 lines (opened, it shows the same 40-item line). Guards: `tests/integration/phase1-pager-submit.test.ts` (409 with nothing written or pushed, sold-out line flagged, 202 with server prices, old pages), `tests/unit/order-pricing.test.ts` (rounding on server and cart), `tests/unit/site-pager-request.test.ts`, `tests/unit/site-order-code.test.ts`.
- **Left:** the waiter page (`waiter.js`) still prices from its own menu copy (see the next entry: the cashier's scan is the priced checkpoint). A line whose name is empty is dropped from the request, which would shift the 409's line order against the cart (names come from the menu, so not seen in practice).

## A percentage item offer was rounded per unit; a cart line that went sold out kept its name (Job 9, Dec 16)

- **Symptom (live browser test):** 20 of an item at 20.05 with a 50% product offer came to 200.60 in the cart and on the staff card instead of 200.50. After a live menu update the cart line of an item that went sold out left the total but still read as a normal line.
- **Cause:** the published offer price is rounded per unit (`schedule-effects.ts`: 10.025 to 10.03), and the cart (`catalog-data.js` price, `cart.js` `lineOf`) and the server (`domain/order-pricing.ts` `priceOrder`) multiplied that rounded unit. `menu-refresh.js` repainted cards but nothing marked a cart line whose item went sold out.
- **Fix:** a percentage offer whose after price is its unrounded unit rounded keeps that unit (`catalog-data.js` `mapProduct`, server copy `exactPriceOf`), lifted by a ten-millionth of its fraction so a half rounds up in binary floats; a whole price is unchanged, so the demo's prices are the same. The cart rounds once per line (`lineOf`), passes the line over its qty as `priceMinor`, and `cart-order.js` `amounts` rounds each line total back to whole minor units; the server repeats the same float steps, so both agree to the minor unit (swept over prices, percentages, choices and quantities in `tests/unit/order-pricing.test.ts`). A restored cart takes the fraction back from the catalog, and a 409 re-price no longer rounds the server's unit. `cart.js` `restore` (page load and every `Cart.sync`) flags a line whose item is sold out (`out`, never stored); `menu-refresh.js` writes "Sold out" after its name after each update and whenever the cart list is rebuilt (a MutationObserver), and writes the plain name again once the item is back. A flagged line is not sent: `pager-request.js` gives it no name, so it is in neither the order body nor the waiter code, and the 409 re-price maps the reply onto the sent lines only. The order summary hides every line the total leaves out (`cart.js` paintOrder, `srow.hidden = !valid`), so its amounts add up to the Total after a live update and after a reload (re-test Dec 16 had listed a sold-out Croissant at 24.00 over a 65.00 total). Opening the cart tab runs the version check. The pager route checks prices before it reports that no staff phone is subscribed.
- **Left:** a unit shown on the card or receipt reads the rounded price (10.03). The mark matches lines to items by name (two items with the same name share it), and appears once `menu-refresh.js` has loaded (the first tap on an item or the cart tab).

## Cashier "Send to the kitchen" from a scanned order code showed names only and sent sold-out items (Job 8, Dec 16)

- **Symptom:** scanning a guest's order code on the cashier phone and tapping Send answered 201 with no line prices, no total and no sold-out flag on the card, the lock screen or the staff order card; a sold-out Croissant was sent with no warning and a repriced Flat white was invisible. A 45-line code was silently cut to 40 lines (180 became 160) by the owner app's reader and the waiter page, and long names were cut at 60 letters mid-word.
- **Cause:** the scan route (`routes/owner-counter.ts` POST `counter/orders/scan`) was a second, unpriced order path ("No prices travel"): the code carries names only (no item ids, to keep the QR small), `priceOrder` needs ids, and the route never read the published menu. The readers (`order-code-scan.tsx`, `waiter.js`) each sliced to 40 lines, assuming another layer enforced it; the waiter page matched names cut at 60.
- **Fix:** the server prices the code by name: `domain/order-code-pricing.ts` matches each line to the published page's items (either language, cut at 80 or the older 60 letters; bundles by title or joined item names; when two items share a name the one whose options match and that can be ordered wins) and prices it with `priceOrder`, whose "Group: Choice" rule checks the options. A line no item has is flagged `not_on_menu` (staff see "Not on the menu"); `gone` stays for an item the page has but no longer shows, and for the guest route. Long names are cut for staff at a word with "…" (`apps/owner/clip-words.ts`), never mid-word. The route reads `PRICING_PATHS` in its one page read. Request fields: `preview: true` answers 200 `{ lines, totals, offers }` and writes and rings nothing; a sold-out, unknown-choice or not-on-the-menu line answers 409 `order_flagged` with the same view until the cashier sends `confirmFlagged: true`; `expectTotalMinor` (the total the card showed) answers 409 `prices_changed` when the menu changed since; over 40 lines answers 422 `too_many_items` with `count`. The push carries line prices, flags, offers and totals exactly as a priced guest order. A page with no published menu sends names only, as before. The cashier card asks for the preview right after the scan and draws it with the staff order lines (`order-lines.tsx`), labels the button "Send anyway" when a line is flagged, and refuses a code over 40 lines with "This code has N items; only 40 can be sent. Ask the guest to send a second order." (Arabic too); names are read whole up to 80 letters, cut by letters, and wrap. The waiter page refuses over 40 lines with the same line and matches 80-letter names; it sends nothing to the server, so its totals come from the menu it loaded and the cashier's scan is the priced checkpoint. Guards: `tests/integration/phase1-order-scan-pricing.test.ts`, `tests/ui/owner/order-code-scan-priced.test.tsx`, `tests/ui/owner/order-text.test.tsx`, `tests/unit/order-text-cut.test.ts`, `tests/unit/site-waiter-page.test.ts`.
- **Left:** the staff card names a not-on-the-menu line with the existing `gone` words ("No longer on the menu"). Prices are taken at the scan, not the code's minute, so a time-limited offer that ended before the scan is not applied (the cashier sees this on the card before Send).

## Stamp count on the guest's phone stayed old for up to a day after an order (Dec 22)

- **Symptom:** a guest orders, staff add the stamp, and the next cart visit still reads "You have 1 of 8 stamps". Three orders with a stamp after each showed "1 of 8" every time until 24 h passed (found by running `phone.js` in Node against a fake server; the owner had seen the count follow each new stamp before).
- **Cause:** commit 4926261 (Dec 12, "Loyalty: fewer D1 writes per guest", part of the owner-approved loyalty cost plan) replaced the random card token stored per order (9e47d60, table `loyalty_card_links`) with one signed token per guest, so nothing is written for it. `phone.js` (a01e41f) read the count again only when the kept copy was a day old or the token's last 8 characters changed. A new token per order had been the after-order refresh; with the same token every time it never fired. The commit message even listed "the phone keeps its count without asking again" as a benefit. `phone.js` was not changed, and its tests used hand-made tokens, so nothing covered two orders with the same token.
- **Same cause, same symptom:** any change on the server showed up to a day late on the phone: a free item already redeemed could still read as ready, and an undone stamp, a cancelled order's stamp or an owner's count fix too. Display only: the server's count is right and redeeming is checked on the server.
- **Fix:** a saved order (`SitePhone.remember`, used by the on-site Confirm and by the delivery/pickup send) marks the kept count out of date (`d: 3`, reads left) and keeps its value for display. While marked, the count is read again once the last read is 5 minutes old; a count that has not moved yet leaves one read fewer, one that moved ends the mark. So staff can stamp some minutes after the order without the old count being locked in for a day. Worst case 3 reads per order, only on cart visits that load `phone.js`; guests who only browse still make none. Guard: `tests/unit/site-phone.test.ts` (same token across three orders: 2, 3, 4; an order never stamped: 3 reads, then daily).
- **Also (owner ask, Dec 22):** the empty cart shows the last known count kept on the phone ("You have 3 of 8 stamps", and a ready reward), Arabic and English, with no request of its own; nothing with loyalty off, no kept card or a pending card. `phone.js` repaints it when it reads a new count. Replaced the same day by the stamps card of `empty-cart.js` (next entry).
- **Since the evening of Dec 22** `stamps.js` owns the kept count and this rule (`due`), and staff's Confirm brings the count in the order's own status answer, so the three reads are only a fallback (next entry but one). Its guard moved to `tests/unit/site-stamps.test.ts`.
- **Keep:** the count's refresh must follow an order or a stamp, never a change of the card token.
- **Accepted by the owner (Dec 22), low risk:** the order's answer gives the view-only card token for whatever number was typed (since 4926261; before, it opened only after staff stamped that order; da74d12, Dec 13, made it view-only so it cannot redeem). So someone who knows another guest's number and sends a real order can see that guest's count and ready reward, not their name, orders or free item. Left as is: hiding the count until staff stamp would hide real guests' stamps on a new phone, and only an SMS or WhatsApp code fully fixes it, which the owner decided against.
- Checked by reading, no problem found: the indexes 0025 dropped (the cleanup walks rowid order; the cashier cap moved to the business-day index, which 0043 replaced later), and old random tokens (the server answers 404, the phone forgets them).

## Order again and the stamps left under the empty cart: rules to keep (Dec 22)

- **What it is (owner, Dec 22):** on a phone that keeps a last order (`nextap:last:<pageId>`) or a stamp count (`nextap:stamps:<slug>`), an empty cart also shows the last order with one Add to cart button (`empty-cart.js`), and how many stamps are left to the free item with dots (`stamps.js`). Each is loaded only on such a phone; no request for data.
- **Prices:** the kept order's prices are never used. Each line is matched to the menu in the page and takes its price; the guest still reviews and confirms.
- **Left out and named in a note:** an item sold out or gone, a choice sold out or gone, an item that now has a required choice the guest never made. With nothing left to add, there is no card.
- **Bundle offers** are known in the cart only by their place in the offers list (`__bundle_offer_0`), so another offer can stand there on the next visit: a kept bundle is taken back only when its name is the same. A bundle kept from the page's other language can therefore be left out.
- **Hidden while an order waits for staff** (`nextap:sent:<slug>`): the same items beside "waiting for the restaurant" invited a second send of the same order.
- **When the last order is written (`cart.js` `keepLast`):** the server saved it; the guest left for WhatsApp; or the page has no pager, so the waiter took it from the phone. Not on a failed send or on Cancel. The server's answer empties the cart a second before the countdown opens WhatsApp, so an empty cart must never overwrite it.
- **Group orders:** the phone that sent the group's order keeps the whole of it, friends' items included.
- Guard: `tests/unit/site-empty-cart.test.ts`. Not checked in a browser yet.

## Confirm gives the stamp, and the guest sees it: rules to keep (Dec 22)

- **What it is (owner, Dec 22):** staff's Confirm also stamps the guest's loyalty card, with Undo beside it; the guest's page then plays the stamp film with the empty places left, or the chest with the free item's QR when the card is full.
- **The order always confirms.** The confirm is written first; whatever stops the stamp (gap, minimum, cashier's limit, loyalty off, tier 3, no cashier signed in, no number, a failed write) is only a reason in the answer (`domain/loyalty-confirm.ts`). Never let a loyalty error reach the confirm.
- **One stamp per order.** The key is `order-<orderId>` from every staff phone, so two taps, a retry or a lost answer give one. Group guests are stamped only as many as staff count, before or after Confirm; Confirm alone never stamps them.
- **No extra request.** The count travels in `/api/pager/<slug>/status`, which the page already asks (`stamp_note` on the order's row). A check that lands in the second between the confirm and the stamp answers `soon`, and the page asks once more after 4 s.
- **The QR is only for the phone that sent the order** (its `nx_pager` cookie), only when that order completed the card. A typed number alone must never bring a code that redeems (da74d12). The code (`domain/loyalty-win.ts`) stores nothing, works once, and stops on Undo or when the free item is given by number. A guest without the code tells the cashier their number; the card says so.
- **One film per stamp.** `news` in the kept count is what was not shown yet; it is cleared only when the film's file is in, so a dropped download shows it on the next cart visit. A film for an order of an earlier visit waits until the cart is opened.
- **Weight:** a phone that keeps neither a count nor a card token downloads none of it. With only the token (`nextap:card:<slug>`), `cart.js` still loads `stamps.js`, which reads the count on a cart visit (one `POST /api/loyalty/card/<slug>`, then once a day at most); until Dec 23 such a phone never saw it. `stamps.js` about 2.1 KB, the film 8.5 KB only when there is a new stamp, the chest 6.8 KB more only when the card is full.
- **The winner always gets the QR.** When the chest's file fails twice or is over 4 s late, `stamp-card.js` draws the code plainly (the browser check of Dec 22 found a winner with no code). Its QR takes 44 characters at most, so `winCode` must not grow.
- **No dead code at the counter (browser check, Dec 22):** after Undo, or once the free item was given, the page kept saying "ready" and Show my code opened a code the counter refuses. Now the page asks (`POST /api/loyalty/card/<slug>` with the code; the answer's `code` says whether it still works; one D1 read, no write) when the guest taps Show my code, and once each time they come back to the page with the cart open while a free item is ready. Guests with nothing ready ask nothing more, and nothing polls. Offline, or with no answer in 4 s, the code shows all the same. The read comes before a waiting film, so none celebrates a free item that is gone. A code that is on screen closes the same way when the guest comes back to the page or the page hears of the Undo. Not covered: a page left open and untouched, until the next tap or return; the counter refuses the code all the same (`SiteStamps({})` asks at once for whoever hears of an Undo).
- **A phone that has only the code** (staff typed its number, so it has no card token) is answered by the code alone; after Undo it is told nothing of the card, since the number may have been someone else's.
- **Font of the film:** the English page sets Poppins on its texts and leaves its body with the browser's serif, so `stamps.js` passes the film its font; the Arabic body has Tajawal.
- **Deploy order:** the staff Worker first (it owns the order book's Durable Object, which gains a column and new calls), then the owner and public Workers.
- **QR gold:** the free-item page and the chest use a deeper gold on white, since the shared gold is hard to read in glare; the business and Wi-Fi codes keep the shared one.
- Guard: `tests/integration/phase1-loyalty-confirm.test.ts`, `tests/unit/site-stamps.test.ts`, `tests/unit/site-stamp-film.test.ts`, `tests/unit/site-sent-order.test.ts`, `tests/unit/order-stamp.test.ts`, and the cost in `tests/integration/phase1-order-feature-cost.test.ts`. Not checked in a browser or on a phone yet.

## From the confirm to "Your order is ready": rules to keep (Dec 22)

- **What it is (owner, Dec 20 and 22):** a confirmed order stays on the guest's page as "Confirmed, being prepared", with the minutes left: the longest "Ready in" item time plus the café's extra minutes, or, when no item in the order has one (an order whose menu was not read for pricing too), the café's default time, 15 unless changed and without the extra minutes. No countdown only when the owner turned the default off (owner, Dec 24). Staff tap Ready; the page rings and vibrates every 4 seconds, for two minutes at most, until the guest taps "I got it" / "استلمت". The same words serve a waiter bringing it and a guest collecting it: there is no setting for that, by the owner's choice. The button is there from the confirm, for staff who forget Ready; it can be undone for 5 seconds, and an order taken before Ready does not ring.
- **Received is its own state (2026-12-23):** confirmed, ready (staff), received (the guest's "I got it", `guest_got_at`; the guest never writes `ready_at`). It is recorded once, after the Undo time, only from the phone that sent the order, never on a cancelled one (cancel wins and the card says so). An order a waiter's scan brought in (`scanned`, its row carries the staff phone's key) takes the tap from whoever holds its id, a random one only the guest's page and the café have. A received order that staff never marked ready is closed: a later Ready answers `already` and pushes nothing. The card leaves only by the tap or OK on a cancel; with no tap it goes two hours after Ready and nothing is recorded, so staff keep reading "ready, not collected yet".
- **No tap is dropped while it can still be sent:** the phone keeps it (`nextap:got:<slug>`) from the tap until the server says it recorded it or has no such order, for 24 hours (the order's row lives 48), and sends it over a connection already open, else one POST. It tries again on the next visit, on coming back to the page and on coming back online, and on page hide with a keepalive request. No timed retries. A page that left before the answer sends once more on the next visit; the server writes once. No refusal drops it: any other status, or a `later` answer (not this phone, not confirmed), keeps it, and the next of those moments asks again. Still lost: a page never opened again after a failed last request, cleared or blocked storage, a lost `nx_pager` cookie on an order the guest sent, more than 24 hours, a Worker rolled back to before the route. The time stored is when the server heard, not the tap's.
- **An order a waiter scanned reaches the guest's page (owner, 2026-12-23; before, only a second Confirm on the same open page did):** opening the order code of a send that failed keeps the order on the phone (`nextap:code:<slug>`, `group-cart.js`, the last 4, a day at most). The status route is asked when the page is opened or reloaded, comes back on screen (15 s apart), is back online, and before a Confirm; never on a timer, and after 30 "not there" answers no more. Once the café has it, what the code held leaves the cart (what was added since stays) and the order goes on as one the phone sent. Until then the same table and items keep the same order id, so it is never a second order; changed items are a new order. A code over 3 hours old is dropped on the next "not there". As intended or not covered: the page hears of it only once the code is entered into the café's order book (the cashier screen or the owner app's scan; the waiter page alone keeps it on the waiter's phone); a free item's one-time code still goes only to a phone that sent the order; a code carries no group members, so a scanned group order stamps no friend, as before; and after a `prices_changed` answer to a resend within a minute of one that arrived, the page shows the network's one-minute wait.
- **The connection after Ready:** kept, never opened again, until the tap or 20 minutes after Ready (at most 14 pings, about a quarter of the price of the one request it saves; a request is worth about 63 pings). After that the tap is one request.
- **The ring still runs until "I got it"** for up to two minutes (20 seconds on each return), so a guest may tap only to stop it before collecting. Without that tap it stops by itself, on closing the page, on locking an iPhone, or by the phone's volume; there is no mute button. Undo after a tap also silences it.
- **Where to change it:** the page's words and every timing are at the top of `site/order-ready.js`; the notification's words are in `domain/guest-pager.ts` (`PUSH_WORDS`). `LIVE = false` turns the live connection off and leaves the checks.
- **One connection or the checks, never both.** While the connection is good the page asks nothing. Two that never answer (a network that blocks WebSockets) and it goes back to the checks. An order just sent waits 8 seconds before it connects, so a guest who puts the phone away at once costs nothing. An iPhone closes it when the page is hidden, since iOS freezes the page.
- **"Page open" is the last ping, not the open socket.** A locked phone's connection lingers. Ready's answer says `open` only when the page pinged in the last 95 seconds, and staff are told plainly when neither a notification nor an open page reached the guest, with a WhatsApp button for a guest with a number.
- **What no page can do:** Safari shows no notification and plays nothing for a page that is closed or behind the lock screen, unless it was added to the Home Screen. A page may play sound only after a tap on it. Many Android phones delay a notification while they save battery. The guest sees "ready" as soon as they open the page.
- **An order the café never marks ready** leaves the guest's page two hours after the confirm (a ready one, two hours after Ready); the countdown never turns red or negative.
- **Staff cancel of a confirmed order (24 hours):** the stamps it gave go back only while each is still its card's latest and no free item was given after it; otherwise it stays and staff are told. The guest's page says the restaurant cancelled, and its kept stamp count is read again.
- **Weight:** a guest who sends no order downloads none of it. `order-ready.js` and `sent-order.js` (about 4.4 KB each) come after an order. `cart.js` adds it just before it asks for `sent-order.js`, which works alone when it is missing.
- **The cancelled message has the page's font in English** (`.or-say:lang(en)` in `order-ready.js`): the English body has no font of its own, so a bare `.cart-status` showed in the browser's serif. The Arabic body gives Tajawal.
- **The status answer only gained fields** (`made`, `in`, `ready`, `by`); a ready order still reads `confirmed`, so a page cached before Dec 22 behaves as it did.
- **Deploy order:** migration 0055, then the staff Worker (it owns the order book's object, which gains columns and calls), then the owner and public Workers.
- Guard: `tests/unit/site-order-ready.test.ts`, `tests/unit/guest-pager.test.ts`, `tests/ui/owner/order-made.test.tsx`, `tests/integration/phase1-order-book-runtime.test.ts` (the connection and the rows, in the Workers runtime), and the cancel in `tests/integration/phase1-loyalty-confirm.test.ts`. Not checked in a browser or on a phone yet.

## The order pager: rules to keep (Dec 22)

- **What it is (owner, Dec 22):** a confirmed order's card drawn on the receipt's own paper: a printer prints it, a stamp puts the minutes on, a ring counts them, it tears at Ready and goes into the bin on "I got it". `site/pager-show.js` and `site/paper.js`; the paper's drawing, stamp and sounds are `receipt.js`'s, the bin `crumple.js`'s. No request of their own. Without any of them the plain cards of `order-ready.js` stay.
- **Never two films at once:** `window.SiteStage` (a `performance.now()` time) says until when the stage is taken. The pager's print takes it, its own "I got it" bin takes it for 4.2 s (the broom's ending; Undo: 1.2 s), a receipt on its way to the bin takes it (`receipt-away.js`), and the pager and the stamp's film (`stamps.js`, after its file is in) wait for it. The pager also waits while a window, a receipt or the stamp's film covers the page, looking every 400 ms.
- **A keyboard keeps its place:** "I got it" and Undo are replaced by each other, so the tapped button's focus is handed to the new one (`pager-show.js`, without scrolling; a finger gets no ring). The plain cards of `order-ready.js` (pager files missing) do not: no room under its size limit.
- **Only the stamp film's own `div` counts as that film:** prices (`<flow-number>`) have a shadow root too.
- **The stamp's sound is played by whoever brings the stamper down** (`receipt.js`, `paper.js`), never by the shared `press()`, or it is heard twice.
- **Weight:** only a phone with a sent order downloads it (`paper.js` about 6 KB, `pager-show.js` about 9 KB), after `order-ready.js`, once the page has loaded and is idle (asked for sooner, they held a returning guest's page back 2 s on slow 3G), or 2.6 s on while a receipt is open. Until then the card is plain. A card with a number also has the loyalty films fetched ahead.
- Guard: `tests/unit/site-pager.test.ts`, `tests/unit/site-order-ready.test.ts`. How it looks and sounds is checked in a browser; not checked on a phone.

## The order receipt: rules to keep (Dec 22)

- **What it is (owner, Dec 22):** `site/receipt.js` draws the receipt and plays its film; `cart.js` (`showConfirmReceipt`) works out what is on it, with the same checks, sums and WhatsApp text as before. The owner chose the order of information: the café and the table or order type, then the guest's own details, then the items, then the money, with the total always in view.
- **The paper rests on the printer (fixed Dec 23).** A short order on a tall phone was centred on the screen while the printer stayed at the bottom, so the paper came out of empty space (390x844, 2 items: about 140 px above the printer). Cause: `.cf-window` took half the spare height with `margin-bottom:auto`. All of it now goes above the banner; the paper's foot is one small step above the buttons at any length and height, and it prints out of the slot.
- **The cart shows dimmed behind the receipt (owner, Dec 23).** A flat see-through colour, the café's `--primary` (52% with black) at 86%; no blur and no `backdrop-filter`, too heavy for weak phones. Two dark patches keep it clean: a soft `box-shadow` behind the banner, so no words of the cart run under its text (10.7:1 or more on every template), and `--night` behind the buttons. Keep the second: the opening between the two buttons is painted `--night` (`GAP`), so anything lighter there shows as a patch. `.cf-overlay-off` shares the background and `receipt-away.js` fades it out with the receipt.
- **The stamp lies on the details' labels, never on a value, an item or a price.** Labels keep 42% of the line for it and a receipt with few details keeps 98 px of height. A new row in the details must keep that.
- **No order waits for the receipt.** The file is asked for on the first touch in the cart. When it is not in at Confirm, a plain slip opens at once with the same buttons and nothing changes under the guest's finger later; its WhatsApp opens on a tap only, with no countdown.
- **A tap is heard on the way down (`addEventListener(..., true)`).** `phone.js` listens on the Open WhatsApp link itself and sends the order to staff phones unless the tap was stopped. Heard on the way up, a pickup time that had passed was refused on the page and still sent (found and fixed before the receipt went in). The countdown asks too, at 1 as well as at 0: `phone.js` sends as the count shows 1, so a time that passed with no tap was still sent to staff (fixed Dec 23).
- **Names other files look for:** `.cf-overlay` directly in `.app`, `a.cf-done`, `[data-cf-count]` whose `value` counts to 1 (`phone.js` sends then), `[data-cf-cancel]`, `[data-cf-code]`, `.cf-stamp`, `.cf-total`.
- **The receipt's style is in the file, in the head.** `site.css` is written into the body, so at equal weight `site.css` wins: a rule for `button` or a class it shares needs more weight in `receipt.js`.
- **What comes over it:** the stamp film (z-index 2147483000, its own keys) when staff confirm while it is open, and "Your order is ready" (z-index 80, its button is in the receipt's round of Tab stops). Escape closes only what is on top.
- **Nothing is drawn for a guest who only looks.** The paper, the wood and the brass are worked out on the phone (`ahead()`), 6 ms at a time in idle moments, once the guest touches the order's details or the summary. As one piece it held a slowed phone for about half a second (browser check, Dec 22). A receipt that opens before they are ready shows ink with no stamp in the hand, and plain paper only until the sheet is done: the folds and grain then fade in (at once under reduced motion). A receipt closed by then is not painted.
- **The folds were often missing from the first receipt (fixed Dec 23).** On a guest's first touch in the cart `receipt.js` had not arrived, so `cart.js`'s `ahead()` call reached nothing, and the receipt painted its paper once, before the sheet was done, and never again. Now `receipt.js` starts `ahead()` itself on arriving when the details or summary were touched first (it sees the `receipt-away.js` that `cart.js` asked for with it; not under an open plain slip, whose stamp word the receipt's style would hide), and an open receipt takes the sheet when it is done. A ball already worked out for the bin by then keeps plain paper (only a sheet later than the whole film). The pager (`paper.js`) already asked again until the sheet was there.
- **The tap on Confirm draws nothing either.** The first picture needs no measuring and no canvas; paper, ink and stamp follow one by one while the printer rises.
- **The printer's body becomes the buttons: this exact move is the owner's choice, picked from five.** The body closes into one cream bar, a clean space opens between two buttons, then both colours come up together. The browser check named the thin seam at the start and Cancel's pale moment as flaws; the owner saw them and kept them. Two repairs were turned down: buttons that fill while the body sinks behind them, and a gold bar with a dark plate running across Cancel (it left a gold piece beside Cancel on an iPhone). Do not retime or recolour it without asking.
- **A very short screen (landscape) scrolls the whole receipt**, with the buttons kept at the bottom. `overscroll-behavior: contain` on the inner part stopped that scroll. Lines still printing cannot be scrolled to, so on screens up to 480 px high a scroll during the film ends it, as a tap does (before: about 1.1 s with the last lines out of reach). Taller screens play on.
- **No character outside the page's first font files.** `\u2066` and `\u2069` around the tax percent made every Confirm fetch `open-sans-latin-400.woff2` and lay the whole page out again during the film (at 4x CPU the step after the first picture relaid 2,167 of 2,247 boxes and took up to 90 ms; without the marks 6 to 14 ms). `receipt.js` sets such a part left to right with its own `<span dir="ltr">` (the third item of a sums row). The other two weights and Poppins have the same split.
- **A finger on a button that is not drawn yet skips the film;** it does not press the button. A key press does.
- **Film:** transform and opacity only, everything cancelled at the end, a tap skips it, none under reduced motion. The finished receipt is whole before the film starts, so a film that fails changes nothing.
- **Weight:** a visitor who never opens the cart loads about 1.2 KB less than before it; a guest who touches the cart loads the 8.0 KB file.
- Guard: `tests/unit/site-receipt.test.ts`, and the receipt steps in `tests/e2e/customer-view.spec.ts`. Checked in Chromium only (Dec 22: pixels and animations against the approved file, 360x640, 640x360, 740x360, CPU 4x), not in WebKit and not on a phone. Still a little heavier than the receipt it replaced: worst frame in the first half second after Confirm 67 ms against 55 ms. Heap growth over the first 20 opens is higher (0.27 MB against 0.18 MB) but is compiled code: later rounds grow alike and no element or listener stays. A memory probe must not keep element handles (`waitForSelector`), or every closed receipt looks leaked. The receipt tests in `customer-view.spec.ts` stop before the receipt opens (their add and fill-in steps are out of date), on the branch before this receipt too.
- **Every close goes into the bin, a sent order's too (owner, Dec 22).** `receipt-away.js` draws the paper flat, `crumple.js` throws it, `paper-sound.js` is heard. To the page's other files the receipt is closed at the tap (no `.cf-overlay`, dialog, link or countdown left); the receipt leaves the page about 0.6 s later and the bin's layer after 1.9 s (3.9 s on a miss, 7 s at most). Reduced motion closes plainly and silently. The bin misses one time in three, never the first time on a phone. Which ending is settled when the ball is worked out (0.3 s after the film), so a test that forces one (`SiteBall.miss`) must say so before that.
- **`receipt-away.js` and `crumple.js` are the approved ones, byte for byte, and `paper-sound.js` makes the approved sounds, sample for sample**; `crumple.js` and `paper-sound.js` are shared with the order pager. Both start themselves as a Web Worker from their own address: never bundle them, and a Content-Security-Policy on the customer page would need `worker-src 'self'`. `cart.js` asks for them after `receipt.js` and unordered (`async`), so a stalled one holds no later script; without any of them the receipt just closes.
- **The page's sound is opened inside the Confirm tap** (`window.SitePaperSound?.()` before anything is awaited). Moved after the server's answer, an iPhone prints in silence. Chromium checks only the calls: nobody has listened on a phone.

## The paper sounds are made off the page: rules to keep (Dec 23)

- **What it is:** getting the sounds ready (`SitePaperSound()` with no name) starts `paper-sound.js` as a Worker; it makes the ten sounds and hands each over. The page's own work for them went from about 90 ms in idle pieces to taking them in (Chromium, unthrottled).
- **Never without sound:** no Worker, one that fails, or one silent for 3 s is closed, and the page makes what is missing in idle pieces, as before. A sound wanted at once is still made on the spot (`now(name)`). After a silent Worker the sounds are ready about 3.4 s after the first touch instead of 0.4 s; a sound asked for in those seconds is made then, or left out where a late one would be out of step, as before.
- **Change a sound:** only the recipes in `SOUND`; the Worker runs the same file, so nothing is written twice.
- Guard: `tests/unit/site-paper-sound.test.ts` (Worker and page sample for sample, and each way of falling back). Checked in Chromium only, not on a phone.

## The stamp films' sounds: rules to keep (Dec 22)

- **What it is (owner, Dec 22):** `site/stamp-sound.js` makes the films' soft sounds on the phone, with no sound file: one tap with a bell for a normal stamp, and a longer piece for the stamp that completes the card, in step with its new wave of hopping stamps and the chest's jumps. The owner set each level by ear on an iPhone.
- **When it loads:** `stamps.js` asks for it beside the film, only when a film is about to play (not for Show my code). About 3.7 KB; a guest with no new stamp downloads none of it.
- **The film never waits for it.** A file that is late, dropped or broken leaves the film silent and otherwise the same, and a sound that is not ready on its moment is left out. A dropped download is asked for again with the next film.
- **It starts itself as a worker** to work the sounds out off the film; with no worker it works in small pieces on the page. A CSP on the guest page would need `worker-src 'self'`.
- **Sound needs a tap.** The file listens for one itself, only from the moment it is on the page (`order-ready.js` keeps its own sound and does not open this one). So an iPhone with no tap since then plays the film silently; the silent switch keeps it silent too.
- **`stepOf` and `KNOCKS` stand in both `last-stamp.js` and `stamp-sound.js`:** change both, or the sound leaves the picture.
- Guard: the download order in `tests/unit/site-stamp-film.test.ts` and `tests/unit/site-stamps.test.ts`. No unit test covers the sounds themselves. Not checked in a browser yet.

## Arabic: the announcement tape ran out on the right (Dec 23)

- Symptom: on Arabic pages the message loop was not endless: an empty stretch (up to 642 px at 360 px wide) followed the last copy. The dot also sat against each Arabic message, and with reduced motion the message sat at the left and a long one lost its start.
- Cause: a track wider than the bar starts at the right edge of a right-to-left box, so `translateX(0 → -50%)` moved it away from that edge. The dot had a physical `margin-left` inside a right-to-left item.
- Fix: `.tape{direction:ltr}` and `margin-inline-start` on the dot (`site.css`). The track takes the page's direction from the server (`site-profile-top.ts`), so with reduced motion an Arabic page's still message sits at the right, and the message may shrink, so a long one is cut at its own end.
- Guard: `tests/unit/site-rtl-mirror.test.ts`. Chromium at 360, 390 and 768 px, short, demo and long messages; not on a phone.

## Arabic: price digits cut off, and "ج.م" above or below the amount (Dec 23)

- Symptom: rolling numbers were cut at the top with the next digit peeking in below; "ج.م" sat 2 to 5 px below a rolling amount and about 4 px above a plain one.
- Causes: Arabic faces (Tajawal and the template body faces) set their digits high in the 1em line a rolling window is. `flow-number`'s layout containment puts its baseline at the box's bottom, not at its digits' baseline. A rule raised every `.cur` by .32em (owner, Dec 15), while the other prices had "ج.م" on the baseline.
- Fix (`site-rtl.css` and two rules in `flow-number.js` that do nothing without it): no layout containment on Arabic pages, a joiner before the digits gives the number their baseline, the digits are lowered .2em in the window and the number raised by the same `translate`, and the `.cur` raise is gone. A sentence with a price keeps the amount and currency together with a non-breaking space (`cart.js`, offer details in `catalog.js`).
- Keep: check that a new Arabic face's digits stay whole. Where "ج.م" sits beside them: the next entry.
- Guard: `tests/unit/site-rtl-mirror.test.ts`. Chromium, all 37 templates (baselines within 0.66 px as computed, 0.2 px on the drawn dots of five faces); not on a phone, no WebKit.

## Arabic: the number looked higher than "ج.م", and "ج.م" small (Dec 23)

- Symptom: with the number and "ج.م" on one baseline the number looked high and, on cards, the currency small (owner).
- Cause: the letters of "ج.م" hang below the baseline, digits do not, so a shared baseline is not level. `.cur` was .8em (12 px at least).
- Fix: `site-price-level.ts` sizes "ج.م" 1.13 times the digits' height and puts its ink on the digits' centre, from numbers measured per face (digits of the body or heading face, "ج.م" of the body face). The two move apart by halves: the price's element drops, `.cur` rises, `line-height:0` keeps row heights. `catalog.js` gives every "ج.م" written inside a text its own `x-c.cur` (in an `x-m.amt` wrapper), rolling and re-rendered text too. Arabic pages in EGP only.
- Keep: change where "ج.م" sits only in `site-price-level.ts`, never with a per-place rule. A new Arabic face file needs its numbers there (a test fails without them). A new element that holds a price on its own goes in its `prices` list; a new script that draws a price on a canvas does not get this. A script must not keep a text node that holds "ج.م": it is replaced, so set text on an element.
- Known limits: honey and cherrypink card prices use figures of uneven height (their heading face), so a single price can be up to 0.7 px off at 16 px. The flat picture of the receipt that is crumpled and thrown (`paper.js`, `receipt-away.js`) still draws "ج.م" on the baseline.
- Guard: `tests/unit/site-price-level.test.ts`. Drawn ink measured in Chromium on all 37 templates at 390 px (six at 360 px): "ج.م" 0.94 to 1.21 times the digits' height, centre within 1.13 px (middle value 0.13); the widest is pixel rounding, for example the delivery fee line with the Rubik body face. Not on a phone, no WebKit.

## Arabic "Candy pop": names and prices could not be read (Dec 23)

- Symptom: on the Arabic page of the `candy` template, item names, prices, the table label and totals were blocks of ink.
- Cause: the template's Arabic heading face is a very heavy display face, and every template used its heading face for names and prices too.
- Fix (owner, after trying it first for names, prices and buttons only): `candy`, and `chefgreen` and `sweetshop` whose squeezed Arabic face was as hard to read, have `"arabic": null` in `site-templates-data-*.ts`. Their Arabic page declares, preloads and names no Arabic heading face, so every word, headings included, is the Arabic body face (bold for headings): one font file less each (candy 11 KB, chefgreen and sweetshop 8 KB). There is no per-role "plain" switch any more.
- Menu headings: in the body face the dots under "موصى به في" nearly touched the alef of the category name below (under 1 px at 390 px). `site-template.ts` gives the name (`.section-name`) 4 px more on those three Arabic pages: 3 px or more of clear gap over the demo and common café category names. An أ, إ or آ that falls exactly under the two dots of "في" (for example "آيس كريم وأطباق") can still touch.
- Not changed: the same two lines touch or nearly touch on most other templates' Arabic pages too (their heading faces), and on the default look with some names.
- Keep: these settings change Arabic pages only. `bunday` and the other templates keep their display face. Keep `candy-arabic.ee432c406a604bb7.woff2`, `chefgreen-arabic.fa18340cda46b9ed.woff2` and `sweetshop-arabic.fd885f4161c34603.woff2`, their `_headers` entries and notices: pages published before this change still name the files.
- Guard: `tests/unit/site-template-fonts.test.ts`.

## Loyalty: a free-delivery order lost its delivery fee twice from the stamp total (Dec 23)

- Symptom: a priced delivery order with free delivery, at or just over the owner's loyalty minimum, was refused a stamp as `below_minimum`, one delivery fee short.
- Cause: `routes/pager.ts` took `totalMinor - deliveryFeeMinor` as the stamp total. With free delivery `totalMinor` already has no fee, while `deliveryFeeMinor` still carries it for staff. `routes/owner-counter.ts` had the same line (table orders only, so no fee).
- Fix: `stampTotalMinor` in `domain/order-pricing.ts` (subtotal less the offers, plus service and tax) is the one place both routes use. What staff and guests are sent is unchanged. Orders already stored keep their old total.
- Guard: `tests/integration/phase1-loyalty-orders.test.ts` (free delivery at the minimum, a paid fee, a table order).

## A repriced item in the cart: rows said one thing, the total another (Dec 23)

- **Symptom:** the café changed a price while the item was in a guest's cart. After a reload or a live menu update the line kept its old price but left the total: the total fell to the delivery fee (15.00) or 0.00, delivery Confirm was refused, and on-site Confirm answered 409 with "New total 204.29" under rows that still said 0.00.
- **Cause:** `cart-order.js` `isValidLine` asked for the line's stored `priceMinor` to equal the catalog price, `cart.js` `restore` kept the stored one, and the 409 handler changed `price` but not `priceMinor`. An invalid line is painted but not counted.
- **Fix:** price is no longer part of validity. `itemFromLine` gives a line the catalog still offers as chosen today's price (`price`, and the whole `priceMinor` that is stored); a sold-out or gone line, or one without its option, stays as saved. `restore` saves a changed price, and `paintOrder` shows the "Prices or items changed. New total {t}…" line with the total it shows, until the next Confirm; the 409 handler sets `price` and `priceMinor` together. A bundle offer's id is its place in the offers list, so a line takes another price only under the same name (`itemFromLine`), and `menu-refresh.js` reads a bundle whose place holds another title as sold out. Guards: `tests/unit/site-cart-order.test.ts` (the validity test changed on purpose: a different price is valid now), `tests/unit/site-menu-refresh.test.ts`, `tests/unit/site-pager-request.test.ts`.
- **Left:** a saved line keeps no option prices, so after a reload a paid option's new price is painted and totalled without the line under Confirm (a page left open does show it). The line under Confirm comes back on a page's next load only if another price changes.
- **Delivery and pickup on a page that has not seen the change (narrowed, not closed).** The receipt and the WhatsApp text carried the old total (163.20) while the server took the order at its own price (197.40): `phone.js` sends no `expectTotalMinor`, and an open page checks the menu at most once a minute. A WhatsApp receipt now asks for a check as it opens (`SiteMenuCheck`; the page is fetched past the browser's copy), and a changed cart price closes it with the line under Confirm while nothing has been sent. The send itself is unchanged. Guards: `tests/unit/site-phone.test.ts`, `tests/unit/site-menu-refresh.test.ts`.
- **Still open:** a tap or countdown that beats the check, or a check that fails, sends the old total in the message while the order is taken at today's price. A change that moves no cart line's price (a fee, the tax, an order offer, an item sold out) does not close the receipt.

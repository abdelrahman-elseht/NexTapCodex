# Prototype site renderer

Purpose: Renders the owner prototype public page as one HTML document, copied from `F:/projects/Components/receipt-printer/confirm-bottom-up/index.html`. `/local/preview/site` renders the profile sections bound to `BusinessProfileViewModel` (demo: `northsideDemoProfile`); `/local/preview/site-raw` serves the slice-1 verbatim page for pixel comparison.

Boundary: Shell and script order live in `render-site-page.ts`. Bound profile markup: `site-body-profile.ts` (frame, preloader, page open), `site-profile-top.ts` (brand bar, hero, Add to contacts, update, quick actions), `site-profile-bands.ts` (services through payment options; empty data omits the band, FAQ and payment bands stay hidden for `faq.js`), `site-profile-frame.ts` (footer and brand-bar templates, footer host), `site-profile-helpers.ts` (name split, paragraphs, icon paths, open status). Shared with the raw page: `site-body-preloader.ts`, `site-body-overlays.ts` (catalog, sheets, cart, navigation; excludes the footer host). Raw copy: `site-body-profile-raw.ts` (verbatim, absolute layout). Text is escaped with `escapeHtml`; links use `safeHref`. Shared view-model contracts and HTML helpers live in `../profile-view-model.ts`; draft section validation lives in `../profile-sections.ts`. CSS, scripts, and assets are static files in `workers/phase1-foundation/public/profile-assets/site/`.

Important files: `render-site-page.ts` (document head, script tags in prototype order, body assembly, owner-preview editor branch), `site-profile-bands.ts` (per-item prototype markup, review tones, top-pick line break).

Owner preview (editor): `site-editor-marks.ts` owns the `data-edit-*` attributes and "+ Add" cards (empty on the public page); `site-editor-samples.ts` fills empty sections from the demo profile and flags them as samples. The catalog markers are added in the browser by `public/profile-assets/site/editor-marks.js`, the cart seed by `editor-cart-sample.js`, and the bridge by `public/profile-assets/editor/`. The public markup must not change when editor marks are off (checked by `tests/unit/site-editor-markup.test.ts`).

Pointers: view model types in `../profile-view-model.ts`; demo values in `../demo-fixtures.ts`; optional-field validation in `../../domain/profile-validation.ts`; tests in `tests/unit/site-profile-body.test.ts` and `tests/ui/public/public-journeys.test.ts`.

Page values: `site-page-data.ts` maps the view model to the `page` field of the site data block (WhatsApp number for Book now, Vodafone Cash number, Wi-Fi settings, About text for the empty cart); `site-body-preloader.ts` exports the gated preloader (hidden until the inline gate `sitePreloaderGateScript` runs; the editor renders no preloader markup).

Cart settings: `site-cart-settings.ts` maps the view model to `settings` (order types from the presentation, charges, WhatsApp destination, receipt shop); the cart behaviour is `public/profile-assets/site/cart.js` and `cart-order.js`. The raw page embeds the fixture settings.

Site data: `site-data.ts` owns the input shape of the embedded `<script type="application/json" id="nextap-site-data">` block and its script-safe encoding; `site-data-fixture.ts` is the demo content (equal to the prototype constants) that `render-site-page.ts` embeds by default. The browser adapter that maps this block is `public/profile-assets/site/catalog-data.js`. Real catalog loading is a later slice.

Arabic (RTL): inline offsets use `inlineStart` (`site-profile-helpers.ts`): `left:` in English, `right:` with the same value in Arabic. `site-demo-ar.ts` is the Arabic demo fixture (`/local/preview/site?lang=ar`). The bottom tabs are mirrored in `render-site-page.ts` (`mirrorTabbar`).

Navigation: Parent [profile-ui](../INDEX.md); static files [profile-assets/site](../../../public/profile-assets/site/INDEX.md); repository map [FOLDERS_INDEX.md](../../../../../../FOLDERS_INDEX.md).

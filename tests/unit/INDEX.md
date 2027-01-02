# Unit tests

Purpose: Verifies focused domain, analytics, media, scheduling, operations, identity, and security behavior.

Boundary: Unit suites should not own worker wiring or end-to-end persistence setup; those concerns belong in integration tests.

Important files: `gift-ask-live.test.ts` (what the live connections are told of a cashier's request for a gift), `gift-pricing.test.ts` (what a loyalty gift takes off, and the guest's `gift.js` equal to the server over 4,000 made-up carts of one person and 4,000 shared ones, and `friend-gifts.js` over 5,000 with several gifts), `profile-labels-cta.test.ts` (owner's renamed titles and buttons on the page and in its scripts, escaping, Book now targets and links, placeholders, language-bound text), `profile-contacts.test.ts` (the list of numbers and links, the older fields it keeps in step, the saved contact), `owner-contact-recognise.test.ts` (what a typed or pasted number or link is), `site-profile-body.test.ts` (bound site profile: empty sections omitted, escaping, review note, About heading, top-pick line break, content validation), `profile-section-validation.test.ts` (movable draft section IDs), `merge-draft.test.ts` (what "Keep my change" saves over another phone's save), `owner-publish-steps.test.ts` (one-Publish request order and EN/AR failure messages), `schedule-offer-bundles.test.ts` (fixed-price offer bundles and per-product offer copy), `phase1-language-and-publish-rules.test.ts` (page-language titles, publish completeness, rating format, SVG rejection, order-type rules), `phase1-catalog.test.ts`, `phase1-media.test.ts`, `phase1-schedules.test.ts`, `phase1-analytics.test.ts`, `public-cache-policy.test.ts`, `public-service-worker-routing.test.ts`, `site-catalog-data.test.ts` (prototype page catalog adapter: demo fixture equals prototype constants, option groups, offers, alternate catalog), `owner-media-upload.test.ts`, `bot-report-questions.test.ts` (the bot's number questions: Arabic-Indic digits in a period, which hours count as quiet), `loyalty-keys.test.ts` (phone normalization incl. Arabic digits and +20/0020, per-business phone hash, PIN hashing), `phase2-schema/staff-brand.test.ts`, and `security.test.ts`.

`owner-today-news.test.ts` covers "Today's news": when "until we close today" and a picked day end, last night's hours, which planned changes run now, and writing the page's own news. `owner-order-history.test.ts` covers pager orders kept on the staff phone: the service worker saves each order in IndexedDB (no test rings, a repeated push keeps the first copy, 60 days and 5,000 limits, the notification still shows when storage fails), the owner app lists, marks and clears one page's orders, and the CSV (BOM, local time, Arabic headers, formula-safe cells), counting orders since the last download, asking the browser to keep storage, telling iPhone, Android and computer (installed or tab, which browser) apart, and the once-a-day download reminder. `owner-late-read.test.ts` covers what the late-minutes read asks and keeps for the made-orders list ("I got it").

`site-sound-wake.test.ts` covers the guest page's one sound output (`order-ready.js`, `paper-sound.js`, `stamp-sound.js` on a stand-in `AudioContext`): woken by the first tap after the load and after each return, never under a playing sound.

`site-menu-times-view.test.ts` covers menu times on the guest menu (`site/menu-times-view.js`): the order of sections, items and offers, the words in English and Arabic on the café's clock, the grey card, and a time that ends with the page open; `menu-times.test.ts` covers the rule itself, and `special-menus.test.ts` special menus (`only`): which one runs, what is off under it, one that ended, clashes and the words. `site-menu-times-cart.test.ts` covers menu times in the cart (`site/menu-times-cart.js`): the grey line at the server's own moments, the button that takes it out, the next time that fits, what the server's 429 greys, and the words in English and Arabic. `site-menu-times-window.test.ts` covers the item window of an off item (`site/menu-times-window.js`): the hours Choose a time offers, when there is no button, the On-site order that turns to pickup or delivery, the choices that cannot be picked, and a cart file that did not arrive.

`site-cart-time.test.ts` covers the guest's time window (`site/cart-time.js`): the hours in words, days, slots, nights and the nearest open times. `order-later.test.ts` covers the server's side of the same time and when staff must start; `owner-later.test.ts` the staff app's list, its reminders and words. `site-order-card.test.ts` covers the words and buttons of each state of a sent and a confirmed order (`site/order-card.js`), `site-friend-gifts.test.ts` friends' gifts in a shared cart on the phone that orders (`site/friend-gifts.js`), `site-gift-line.test.ts` the loyalty gift's line on the bill (`site/gift-line.js`), and `site-gift-help.test.ts` a ready free item on a browser without its code (`site/gift-help.js`).

`owner-number-text.test.ts` covers the one number rule of the owner app's boxes (`apps/owner/number-text.ts`), typed key by key and pasted.

`owner-arabic-customer-word.test.ts` fails when owner-app text uses الزباين or الضيوف instead of العملاء (Help search words excepted).

`category-chip-photo.test.ts` covers the guest menu chip photo choice in `catalog-data.js`: the category's own photo, then a photo of any product in the category, then the lettered fallback.

`site-wifi-qr.test.ts` covers the customer page's Wi-Fi join payload (escaping, open networks).

`wifi-lead-values.test.ts` covers the Wi-Fi form rules checked again on the server (Egyptian mobile numbers, emails, Instagram links).

`order-book.test.ts` covers the page order book: the schema version kept in the object, the key counter seeded from the stored maximum, nightly totals per local day (written once, a missed night caught up), the nightly wake time around a clock change, and the object's alarm (totals, cleanup, sleep when empty). `order-limits.test.ts` covers the owner's order limits (defaults 3 and 2, the 1 to 20 and 0 to 30 bounds, fallback for invalid values) and the form's English and Arabic words. `late-order.test.ts` covers the late-order rule (before, at and after the minutes, answered, missing setting means 5, the 1 to 60 limits) and counter mode marking an order answered.

`order-times-model.test.ts` covers the order types window's pure part (`apps/owner/screens/live-editor/editors/order-times-model.ts`): the form's choices, the line for a real day, emptied days and when the notice before Publish is due. `order-times.test.ts` covers compiling the owner's ordering times into the order plan (`domain/order-times.ts`), checked through the rule at real times: buffers, shifts, midnight, 24-hour days, own times and always on, closed and other-hours special dates, live open or closed schedules, and the validation of the stored choice.

`site-order-rule.test.ts` covers when a guest's order can be sent (`site/order-times.js` through `domain/order-rule.ts`, and as the page's classic scripts): hours, the 5 minutes after closing, after midnight and split shifts, stops, live open or closed schedules, pickup by its pickup time, and both daylight saving nights in Cairo. `site-order-times.test.ts` covers what the cart shows and lets through for it (the guest part of `order-times.js`, on a stand-in cart with a fixed clock): the texts in both languages, opening by itself, a stop starting, ending and lifted, pickup time, a wrong phone clock, and keeping out of the way (no plan, unreadable data, a send under way).

`app-css-coverage.test.ts` checks the built staff and owner apps (`npm run build:apps` first, skipped without a build): every class in a source string that reached the app's built JavaScript has a rule in the CSS that app loads.

`help-content.test.ts` covers Help's documents (both languages, real needs and lessons), who sees what by tier, role, store and settings (and when nothing could be read), no line naming a feature the tier lacks, search with Arabic spelling and typos, old addresses and the contact link. `help-engine.test.ts` covers the lesson and page-tour state machine (every step kind, skipping what is done, pausing, failure, a missing item, resume, "Not yet" on a publish step). `help-topics.test.ts` guards the lessons: every marker they name is on the owner app, both languages with the same placeholders, button names as the app shows them. `help-pictures.test.ts`: every promised picture is on disk in both languages at its recorded size, nothing else is, and a step without one shows no box.

`site-waiter-help.test.ts` runs the waiter page's `waiter.js` and `waiter-help.js`: Help is fetched only on its tap, has the same topics in both languages with the page's own button names, and never opens over the scan window. The tour's sentences are checked there too (at most 12 words, both languages, real button names); the tour on a real page is in `tests/ui/public/waiter-tour.test.ts`.

Navigation: Parent [tests index](../INDEX.md).

`order-deals.test.ts` covers the checkout offer rules (validation, dates, days, hours, order types), the server's offer lines for staff and the cart math for every reward; `demo-order-deals.test.ts` covers the demo café's 15 sample offers (valid, seeded unchanged into the public demo, read back by the owner's builder, each applied by the cart in an order that fits it and not in one that does not) and the builder's shortcuts, error text and plain sentence.

`order-text-cut.test.ts` covers cutting staff order text at a word with "…" (`clipWords` and its copy in the owner service worker give the same result) and the lock screen lines for a long item name, a long option list and a scanned line not on the menu (English and Arabic).

`owner-catalog-import.test.ts` covers the owner importer (`live-editor/editors/catalog-import.ts`): CSV parsing, row validation (a name in Arabic or English is enough, the missing language a warning, the page language given the one name, products valid for either page language), the menu reading's structured size groups, unsure marks and add-on groups (`previewRead`), batching and photo matching; `onboarding-menu.test.ts` also covers that a row keeps its printed section whatever d1 answers (sub-sections are not flattened).

`onboarding-menu-agree.test.ts` covers comparing the two reads of a menu page (`onboarding/menu-agree.ts`: only rows whose prices differ are marked, same names matched by section) and `openrouter-tolerant.test.ts` the tolerant answer reader (`bot/openrouter-tolerant.ts`) with the saved answer that lost four rows live.

`onboarding-menu-clean.test.ts` covers the offline clean-up of the menu reader's rows (`onboarding/menu-clean.ts` and its rules): app chrome and the NEW badge, price bands and odd decimals, repeats across screenshots, S/D and M/L size groups, an Extras section as add-on groups (also in the trial catalog), the wiring in `readMenu`, and a trimmed real café read against its truth (`tests/fixtures/griffin-*.json`).

`site-unsent-code.test.ts` covers an order shown as a waiter's code because its send failed (`site/group-cart.js`, with the real `pager-request.js` and `cart-order.js`): when it is kept and asked about, the yes and no answers, an edited cart, two codes, age, the group list and the cap. It reads `cart.js`'s four touch points as text; the browser run covers them.

`order-stops.test.ts` covers how long each stop lasts and the version file's second line; `order-stops-card.test.ts` the owner app's "Orders now" card (which lines show, ended stops, the café's clock, the words).

`arabic-minutes.test.ts` covers how minutes read in Arabic and every place that writes them (`domain/arabic-minutes.ts`).

`count-words.test.ts` covers count texts in both apps: one in English, and the four Arabic forms (`apps/shared/plural.ts`).

`late-lost-times.test.ts` covers the lost orders listed for each kept day of the report page: cancelled and never answered ones, oldest first, without their guest.

`report-ideas.test.ts` covers the report's night ideas without a model: the facts of a day, their "why" in both languages, and everything the check refuses.

`returning-customers.test.ts` covers who came back for the report page: an earlier day, the same day twice, ranges, the 45 kept days and unread days.

`report-page.test.ts` covers the report page in Telegram: what it counts and says for a day, 7 days and 30, the one suggestion of each area, the days its address opens, and where each button goes in the owner app.

`order-sales.test.ts` covers the Sales page's numbers: what a day keeps, the sales read (midnight, late cancel, renamed item, days with no money, branches, very busy day), regular customers and the app's adding up.

`order-advice.test.ts` covers "What to do" under Sales: what is read from the full orders, each suggestion's amount and sentence, which four show first and waiting for enough data.

`offer-start.test.ts` covers opening an offer form from "What to do": the address it travels in, the two-item bundle, an item gone from the menu and the quiet-day discount.

`order-history-edges.test.ts` covers order history's edge cases: missed, repeated and cut-off nightly runs, midnight and clock changes, late confirms, busy days, reading during a write and the 45 day limit.

`owner-clock.test.ts` covers the times the owner and cashier screens print: AM and PM, ص and م in Arabic (`apps/shared/clock.ts`).
`owner-line.test.ts`: when a staff tap goes over the live connection, and when the request goes out instead.

`site-gift-pin.test.ts` covers the customer's gift PIN screens (`site/pin-kit.js`, `pin-ask.js`, `pin-card.js`) in a real Chromium from the files (`tests/fixtures/pin-page.ts`), in English and Arabic.

`bot-init-data.test.ts` covers the check of Telegram's signed launch data (`bot/init-data.ts`): signature, age, cut or doubled fields.

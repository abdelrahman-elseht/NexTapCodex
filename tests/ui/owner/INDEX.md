# Owner UI tests

Parent: [UI test index](../INDEX.md). This folder owns focused owner browser-side boundary tests for owner feature transport and screen behavior.

It excludes Worker route/domain acceptance, shared runtime tests, and cross-role browser journeys owned by the integration suite.
- `page-words-editors.test.tsx`: Button and title text and the Book now picker (built-in words equal the page's own copy, blank boxes store nothing, Done checks match the server, boxes per target, the live example equals the link the page builds).
- `live-editor-contract.test.ts`: bridge message parsing, sparse draft normalization, offer form conversion, and publish issue mapping for the live editor.
- `order-history.test.tsx`: one row of the on-phone order history (table, delivery with number and address, Done/Stamped and Check marks, Arabic words), and the "saved only on this phone" note (last download, keep status and its undo, wording per iPhone, Android and computer, the iPhone tab warning, Arabic).
- `counter-ring-host.test.tsx`: counter mode screens (paused bar after reopening, full-screen ring with one button, order list after silencing, Arabic words).
- `feature-gate.test.tsx`: every plan feature locked below its tier and open from it, the same tiers as the Worker, and what FeatureGate shows while loading, locked and open (menu and loyalty screens).
- `tier-test-fixes.test.tsx`: fixes from the Dec 15 tier test pass (staff phone setup lock, pager screen while the plan loads and on tier 2, the phone Edit button, room under the quick-actions button).
- `table-count-tier.test.tsx`: the number of tables opens at tier 3 with the pager (card, help topic); waiter sections stay tier 4.
- `pager-phones.test.tsx`: the connected phones screen's words (tables as people say them, which phone rings, the stop-orders line).
- `test-pass-fixes.test.tsx`: fixes from the Dec 12 phone test pass (update bar at the bottom, Schedules editor closed on open, plain labels for roles, media, errors, page access and invite results, and the action menu listing every menu page).
- `presses.test.tsx`: "Page presses" (what people pressed on the page): names, zeros, removed buttons and items, the words that say a press is not a sale, Show all, the plan lock, and where the entry stands (a part of Sales, or the menu for those who cannot reach Sales).
- `quick-actions-typing.test.ts`: the floating + button hides while a text field, text area or select has focus and returns on blur.
- `order-text.test.tsx`: long item names wrap whole on the staff order card; a scanned line not on the menu says so (English and Arabic).
- `quick-actions.test.ts`: the + quick actions follow the screen (own entries per screen, none for the screen itself, pager screens hidden off in-store pages, every pressed control marked on a screen) and the Media library names each photo by the spot it was cropped for.
- `update-editor.test.tsx`: the announcement editor's "Does this change today's hours?" in both languages and the special date today already has.
- `order-types-times.test.tsx`: the "Order types and times" window in both languages and the notice before the Publish that starts ordering times.
- `order-stops.test.tsx`: the Stop orders sheet (nothing chosen for what stops unless the page has one type), the cashier phone's two requests, and where the card is.
- `schedule-time.test.ts`: schedule date pickers in the page's time zone (Cairo winter and summer, a clock-change day, bad input).
- `category-photo.test.tsx`: the category chip photo field (picker on each category, EN and AR copy, product-photo library with one crop, remove, save payload).
- `owner-api.test.ts`: owner API fences, including the business revision for people changes and the one retry after `stale_revision`.
- `editor-number-boxes.test.tsx`: order charges, checkout offers and card price boxes typed key by key and pasted.
- `order-page-whole.test.tsx`: a very big order cut short by its notification is read in full once from order history; a whole order asks for nothing; the "more items" line stays when that read cannot be made.
- `unrung-window.test.tsx`: when the window about an order that rang no phone opens: saved values on screen do not hold it, typing that is not saved does, until the save.
- `list-cards.test.ts`: how a list screen saves its cards: a new card once complete, move, remove, Undo, a save sent again.
- `editor-done.test.tsx`: Done in the page editor windows (invalid box, waiting for the save, failure and retry, a late answer).
- `leave-guard.test.ts`: when leaving unsaved typing asks first.
- `signed-out.test.ts`: signed out with a page open: nothing is sent, when the page is kept, back and forward.
- `loyalty-settings.test.ts`: Loyalty stamps screen input rules (leading zeros, Arabic digits, number ranges, 4 to 6 digit PINs) and what one press on a card changes.
- `help-features.test.ts`: what How to use reads for a business (no cart hides orders and stamps; stamps off and no delivery read from settings; a failed read shows the topic).
- `option-default-removed.test.tsx`: the catalog option editor offers no default choice control (English and Arabic) and keeps selection, Required and the multi-choice limit.
- `onboarding-autosave.test.ts`: the setup wizard's low-cost auto-save with fake timers: the 2 s debounce sends one request for several edits, an unchanged value sends nothing, the progress body carries only what changed, a step change flushes, a hidden tab and `pagehide` flush with keepalive (under 64 KB), and a 409 reloads instead of overwriting.
- `onboarding-wizard.test.tsx`: the setup wizard (`screens/onboarding/`): every step in Arabic and English, field status looks (ok, red unsure, dashed empty), the page step (no tagline, the real page's top as the preview, the hours editor, the About section), the quick step (one phone, one WhatsApp, Wi-Fi only with the plan), Continue disabled with a red field, the template and publish confirm sheets (red fields: Review or Publish without them), a skip on every step but done, the publish button only on the publish step, only the logo and cover tiles on the welcome step below tier 3, the flipping top bar, the Home checklist and resume rules, no filler copy.
- `onboarding-fields.test.ts`: how the wizard's fields are read from and written to the profile-view draft, status after an edit, the AI reading, clearing red fields, and hours the AI read (a red week, or a hint when it is not one).
- `onboarding-demo-shape.test.ts`: the wizard writing the page in the demos' shape: the opening week (same hours, day toggles, a day's own hours, no hours when no day is open), the About section and the brand route's About, one phone and one WhatsApp with the social links, the Wi-Fi in the page's `wifi`, no tagline in the progress keys, and the About text sent to the services AI.
- `onboarding-menu-import.test.tsx`: the wizard's menu step after the real-owner run: the import preview as a card per row on a phone (no table, a missing language or an unsure cell yellow and never blocking, no name red), the template buttons' `.xlsx` kept left-to-right in Arabic, the footer's Arabic warning while read rows are not imported (Continue stays allowed), and the publish step listing an empty menu.
- `onboarding-bug-fixes.test.tsx`: the owner wizard's browser-run fixes (the publish sheet never offers publishing without red values when that leaves the page below the Worker's minimum, the menu step opening on the welcome photos or their wait, the wizard's saved language, style card layout and loading turns, short English day chips).
- `onboarding-reload-fixes.test.tsx`: the owner wizard's fixes from a real-owner run: what a reload brings back (the saved view state, the photos' names and statuses, the step a live page reopens at), the Arabic name field never showing a Latin name, empty hours showing empty time boxes, InstaPay links only on InstaPay addresses (with the Arabic error), and two printed numbers filling the phone and WhatsApp boxes.
- `help-host.test.tsx`: the lesson host without a browser: bubble placement and scrolling, blocked areas (also over a list taller than the screen), which marked control is chosen, when a typed field counts, what is kept on the phone (also with blocked storage), and what the pieces say in English and Arabic, with "Not yet" on a publish step.
- `workspace-address.test.tsx`: an owner address that names no screen opens Home, at any depth.
- `offers-end.test.tsx`: the offers list asking before an offer ends, what it says after a save (next publish, a later offer's start date, a never published page), and product names.
- `catalog-save.test.tsx`: the Products screen's Save changes button in place (400 ms, saved only after success, failure and retry, refusal before any request, double tap, edits, Arabic words), the publish outcome attribute and the lesson markers; no DOM, the screen's components run over a stand-in for React state with a faked owner API.
- `live-editor-save-queue.test.ts`: the live editor on a slow connection: Publish and a second edit wait for the running save and use the revision it returns; Publish stops when the last save failed.
- `schedule-publish-words.test.tsx`: what Planned changes says after Publish schedule (runs now, later start, page never published), and the state lessons read.
- `menu-contact.test.tsx`: the link at the bottom of the side menu: Contact NexTap with Help's WhatsApp chat in the owner app (English and Arabic), the email link where an app passes none (the staff app).
- `loyalty-notice.test.tsx`: what the Loyalty screen answers to a press (Saved with Undo, delete), what a saved rule says (page waits for Publish, or works now), and the question before turning off the only manager.
- `staff-place-list.test.tsx`: the staff phone list's search and type buttons, in both languages.

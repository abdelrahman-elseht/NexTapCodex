# Owner UI tests

Parent: [UI test index](../INDEX.md). This folder owns focused owner browser-side boundary tests for owner feature transport and screen behavior.

It excludes Worker route/domain acceptance, shared runtime tests, and cross-role browser journeys owned by the integration suite.
- `page-words-editors.test.tsx`: Button and title text and the Book now picker (built-in words equal the page's own copy, blank boxes store nothing, Done checks match the server, boxes per target, the live example equals the link the page builds).
- `live-editor-contract.test.ts`: bridge message parsing, sparse draft normalization, offer form conversion, and publish issue mapping for the live editor.
- `order-history.test.tsx`: one row of the on-phone order history (table, delivery with number and address, Done/Stamped and Check marks, Arabic words), and the "saved only on this phone" note (last download, keep status and its undo, wording per iPhone, Android and computer, the iPhone tab warning, Arabic).
- `counter-ring-host.test.tsx`: counter mode screens (paused bar after reopening, full-screen ring with one button, order list after silencing, Arabic words).
- `feature-gate.test.tsx`: every plan feature locked below its tier and open from it, the same tiers as the Worker, and what FeatureGate shows while loading, locked and open (menu and loyalty screens).
- `tier-test-fixes.test.tsx`: fixes from the Dec 15 tier test pass (staff phone setup lock, pager screen while the plan loads and on tier 2, the phone Edit button, room under the quick-actions button).
- `test-pass-fixes.test.tsx`: fixes from the Dec 12 phone test pass (update bar at the bottom, Schedules editor closed on open, plain labels for roles, media, errors, page access and invite results, the action menu listing every menu page, and analytics numbers).
- `quick-actions-typing.test.ts`: the floating + button hides while a text field, text area or select has focus and returns on blur.
- `order-text.test.tsx`: long item names wrap whole on the staff order card; a scanned line not on the menu says so (English and Arabic).
- `quick-actions.test.ts`: the + quick actions follow the screen (own entries per screen, none for the screen itself, pager screens hidden off in-store pages, every pressed control marked on a screen) and the Media library names each photo by the spot it was cropped for.
- `schedule-time.test.ts`: schedule date pickers in the page's time zone (Cairo winter and summer, a clock-change day, bad input).
- `category-photo.test.tsx`: the category chip photo field (picker on each category, EN and AR copy, product-photo library with one crop, remove, save payload).
- `owner-api.test.ts`: owner API fences, including the business revision for people changes and the one retry after `stale_revision`.
- `loyalty-settings.test.ts`: Loyalty stamps screen input rules (leading zeros, Arabic digits, number ranges, 4 to 6 digit PINs).
- `help-features.test.ts`: which features the How to use guide reads for a business (no cart hides orders and stamps; stamps off and no delivery read from settings; a failed read shows the topic).
- `option-default-removed.test.tsx`: the catalog option editor offers no default choice control (English and Arabic) and keeps selection, Required and the multi-choice limit.
- `onboarding-wizard.test.tsx`: the setup wizard (`screens/onboarding/`): every step in Arabic and English, field status looks (ok, red unsure, dashed empty), the page step (no tagline, the real page's top as the preview, the hours editor, the About section), the quick step (one phone, one WhatsApp, Wi-Fi only with the plan), Continue disabled with a red field, the template and publish confirm sheets (red fields: Review or Publish without them), a skip on every step but done, the publish button only on the publish step, only the logo and cover tiles on the welcome step below tier 3, the flipping top bar, the Home checklist and resume rules, no filler copy.
- `onboarding-fields.test.ts`: how the wizard's fields are read from and written to the profile-view draft, status after an edit, the AI reading, clearing red fields, and hours the AI read (a red week, or a hint when it is not one).
- `onboarding-demo-shape.test.ts`: the wizard writing the page in the demos' shape: the opening week (same hours, day toggles, a day's own hours, no hours when no day is open), the About section and the brand route's About, one phone and one WhatsApp with the social links, the Wi-Fi in the page's `wifi`, no tagline in the progress keys, and the About text sent to the services AI.
- `onboarding-bug-fixes.test.tsx`: the owner wizard's browser-run fixes (the publish sheet never offers publishing without red values when that leaves the page below the Worker's minimum, the menu step opening on the welcome photos or their wait, the wizard's saved language, style card layout and loading turns, short English day chips).

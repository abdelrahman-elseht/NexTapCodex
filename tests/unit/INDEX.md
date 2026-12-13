# Unit tests

Purpose: Verifies focused domain, analytics, media, scheduling, operations, identity, and security behavior.

Boundary: Unit suites should not own worker wiring or end-to-end persistence setup; those concerns belong in integration tests.

Important files: `site-profile-body.test.ts` (bound site profile: empty sections omitted, escaping, review note, About heading, top-pick line break, content validation), `profile-section-validation.test.ts` (movable draft section IDs), `owner-publish-steps.test.ts` (one-Publish request order and EN/AR failure messages), `schedule-offer-bundles.test.ts` (fixed-price offer bundles and per-product offer copy), `phase1-language-and-publish-rules.test.ts` (page-language titles, publish completeness, rating format, SVG rejection, order-type rules), `phase1-catalog.test.ts`, `phase1-media.test.ts`, `phase1-schedules.test.ts`, `phase1-analytics.test.ts`, `public-cache-policy.test.ts`, `public-service-worker-routing.test.ts`, `site-catalog-data.test.ts` (prototype page catalog adapter: demo fixture equals prototype constants, option groups, offers, alternate catalog), `owner-media-upload.test.ts`, `loyalty-keys.test.ts` (phone normalization incl. Arabic digits and +20/0020, per-business phone hash, PIN hashing), `phase2-schema/staff-brand.test.ts`, and `security.test.ts`.

`owner-order-history.test.ts` covers pager orders kept on the staff phone: the service worker saves each order in IndexedDB (no test rings, a repeated push keeps the first copy, 60 days and 5,000 limits, the notification still shows when storage fails), the owner app lists, marks and clears one page's orders, and the CSV (BOM, local time, Arabic headers, formula-safe cells), counting orders since the last download, asking the browser to keep storage, telling iPhone, Android and computer (installed or tab, which browser) apart, and the once-a-day download reminder.

`cost-model.test.ts` covers the daily cost check's sums: each resource's environment (staging and production apart), month-end projection, the bill split by use, the account and per-environment limits, the error alarm and the logs estimate.

`site-wifi-qr.test.ts` covers the customer page's Wi-Fi join payload (escaping, open networks).

`wifi-lead-values.test.ts` covers the Wi-Fi form rules checked again on the server (Egyptian mobile numbers, emails, Instagram links).

`order-limits.test.ts` covers the owner's order limits (defaults 3 and 2, the 1 to 20 and 0 to 30 bounds, fallback for invalid values) and the form's English and Arabic words. `late-order.test.ts` covers the late-order rule (before, at and after the minutes, answered, missing setting means 5, the 1 to 60 limits) and counter mode marking an order answered.

Navigation: Parent [tests index](../INDEX.md).

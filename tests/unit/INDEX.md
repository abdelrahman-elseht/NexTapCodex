# Unit tests

Purpose: Verifies focused domain, analytics, media, scheduling, operations, identity, and security behavior.

Boundary: Unit suites should not own worker wiring or end-to-end persistence setup; those concerns belong in integration tests.

Important files: `site-profile-body.test.ts` (bound site profile: empty sections omitted, escaping, review note, About heading, top-pick line break, content validation), `profile-section-validation.test.ts` (movable draft section IDs), `owner-publish-steps.test.ts` (one-Publish request order and EN/AR failure messages), `schedule-offer-bundles.test.ts` (fixed-price offer bundles and per-product offer copy), `phase1-language-and-publish-rules.test.ts` (page-language titles, publish completeness, rating format, SVG rejection, order-type rules), `phase1-catalog.test.ts`, `phase1-media.test.ts`, `phase1-schedules.test.ts`, `phase1-analytics.test.ts`, `public-cache-policy.test.ts`, `public-service-worker-routing.test.ts`, `site-catalog-data.test.ts` (prototype page catalog adapter: demo fixture equals prototype constants, option groups, offers, alternate catalog), `owner-media-upload.test.ts`, `phase2-schema/staff-brand.test.ts`, and `security.test.ts`.

`owner-wifi-qr.test.ts` covers the encoded Wi-Fi payload, the escaped QR in the customer page, and the text fallback.

Navigation: Parent [tests index](../INDEX.md).

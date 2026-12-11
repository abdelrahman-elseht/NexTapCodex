# Domain modules

Purpose: Contains the worker's business rules for catalogs, cards, publication, media, analytics, schedules, operations, entitlements, and related entities.

Boundary: Domain rules remain independent of HTTP route wiring and security adapters; route composition is in `src/routes`.

Important files: `catalog.ts`, `catalog-validation.ts` (page-language-aware catalog input rules), `catalog-records.ts` (parsing and validation of stored catalog records read from D1), `publication.ts`, `operating-pages.ts` (which pages run in-store operations such as the pager: each branch, or the main page while the business has no live branches), `public-page-url.ts` (live-page link returned after an owner publish), `profile-validation.ts` (draft rating and publish completeness rules), `profile-presentation.ts`, `profile-quick-actions.ts` (shared page quick-action setting validation), `palettes.ts`, `catalog-publication.ts`, `branch-catalogs.ts`, `media.ts`, `media-slots.ts` (customer photo dimensions shared by encoders and upload validation), `entitlements.ts`, `schedules.ts`, `pager-subscriptions.ts`, `pager-crypto.ts` (RFC 8291/RFC 8292 WebCrypto), `pager-push.ts` (ephemeral payload and delivery), `pager-tables.ts` (table count, waiter sections and which phones an order rings; also used by the owner app), `schedule-offers.ts` (offer payload validation), `analytics.ts`, `staff-brand.ts`, `staff-lifecycle.ts` (business/page archive and card replacement), `owner-grants.ts`, `invitation-delivery.ts`, and `errors.ts`.

`profile-vodafone-cash.ts` validates the optional Egyptian Vodafone Cash wallet stored in the `profile-view` draft section.
`profile-visitor-settings.ts` lists the currencies a business can choose (two-decimal ones, with their English and Arabic labels) and the parts of the visitor messages the owner can reword, and validates the optional `currency` and `visitorMessages` fields of the `profile-view` draft section.
`order-modes.ts` owns owner reads and writes of order types on the draft (pure preset rules live in `profile-presentation.ts`). `wifi-network.ts` owns the Wi-Fi name, password, and the owner-generated QR SVG on the draft (`qrSvg`, validated as a shapes-only SVG). `wifi-payload.ts` owns the Wi-Fi join string the QR encodes (escaping rules shared with `windows.js`). `localized-text.ts` gives the render-time fallback to the page's primary language for optional second-language text.

Navigation: Parent [source index](../INDEX.md).

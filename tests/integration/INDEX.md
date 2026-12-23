# Integration tests

Purpose: Verifies cross-module worker flows, D1 persistence, publication, media, owner routes, security, and recovery behavior.

Boundary: These tests exercise integrated local contracts; isolated domain assertions belong in `tests/unit`.

Important files: `phase1-owner-access-bootstrap.test.ts` (new-business invitation and owner discovery fences), `phase1-owner-profile-settings.test.ts` (Wi-Fi network, order types, sparse-draft publish), `phase1-worker-runtime.test.ts`, `phase1-schedule-publish-scope.test.ts` (planned starts and ends, schedules published to run now and other republishes carry only what guests already see, and never publish a never-published page), `phase1-owner-feature-routes.test.ts`, `phase1-pager-subscriptions.test.ts``, `phase1-loyalty-counter.test.ts` (cashier mode gate, PINs, stamps, undo, free item, daily view, removing a guest), `phase1-late-orders.test.ts` (the owner's late-order minutes: default 5, saving, the 1 to 60 limits, permissions; and the owner's order limits at `/order-limits`: defaults 3 and 2, bounds, one save keeping the other setting, permissions), `phase1-pager-submit.test.ts` (guest orders, including the owner's custom waiting and phone-gap limits), `phase1-publication-races.test.ts`, `phase1-static-host.test.ts` (static host copies through publish, availability, rollback, rename, cron repair and purge), `phase1-edge-purge.test.ts` (the CDN keeps guest files a day: each path that writes or removes one purges its URLs, and a failed purge is retried by the cron), `phase1-query-indexes.test.ts` (query plans on the migrated schema: a page's catalog links read by index), `phase2-schema/business-brand-and-timezone.test.ts`, and the other `phase1-*.test.ts` suites.

Navigation: Parent [tests index](../INDEX.md).

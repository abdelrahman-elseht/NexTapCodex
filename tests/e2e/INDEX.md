# Phase 2 browser tests

Purpose: Exercises completed staff, owner, and anonymous public journeys against the local Cloudflare Worker and app surfaces.

Boundary: Browser tests use synthetic local identities and data only. Staging, production, real OTP delivery, and customer data are excluded.

Important files: `playwright.config.ts` defines local desktop/mobile Chromium projects; `start-local-worker.mjs` prepares isolated synthetic state; `public-offline.spec.ts` covers the published profile's saved-copy flow; `customer-view.spec.ts` runs the customer-view checks (390x844 taps, 4x CPU) against `/local/preview/site`, with failing checks as `test.fixme` labelled by port slice; `owner-access.spec.ts`, `staff-directory.spec.ts`, `staff-archive.spec.ts`, `staff-operations.spec.ts`, and public profile/Wi-Fi/cart/catalog specs cover cross-role boundaries; `review-screenshots.spec.ts` (`@review`, skipped unless `NEXTAP_REVIEW_SCREENSHOTS=1`) captures design-review PNGs to `.tmp-verify/review/<project>/`.

GitHub run (j10 branches, owner's choice 2026-12-17): `.github/workflows/e2e-j10.yml` runs every spec file, one at a time, on a push to a `j10-*` branch whose commit message holds `[e2e]` or `[e2e:<pattern>]`; `ci-summary.mjs` turns the per-file JSON reports into the "E2E results" check run.

Navigation: Parent [tests index](../INDEX.md); synthetic browser data is in [Phase 2 fixtures](../fixtures/phase2/INDEX.md).

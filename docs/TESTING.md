---
Status: current target testing contract
Owner: NexTap Core engineering
Supersedes: none
Path globs: tests/**, docs/TESTING.md, docs/PHASE_4_5_STAGING_E2E_CHECKLIST.md
Topic tags: testing, cloudflare, staging, performance
---

# Cloudflare rebuild testing and acceptance

Follow the three-phase sequence in the [rebuild plan](REBUILD_EXECUTION_PLAN.md). The PRD owns target values; stories and phase specifications own behavior. Map automated and manual evidence in [traceability](implementation/TRACEABILITY.md). The commands below are implemented package scripts; later browser, accessibility, performance, and hosted checks remain acceptance work unless explicitly described as automated here.

## Toolchain and local commands

The project uses Node.js with npm, TypeScript, Vitest 5, Playwright, Wrangler 4, and Miniflare. Vitest's standard config uses the Node environment and includes unit tests, `tests/integration/phase1-*.test.ts`, the Phase 2 contracts, schema, and publication-brand integration tests, and `tests/ui/**/*.test.{ts,tsx}`; it excludes the dedicated recovery test. `npm test` runs this full configured Vitest suite. `test:integration` is a convenience subset with an explicit filename list, not the full integration run.

Playwright E2E tests live in `tests/e2e/` and use `tests/e2e/playwright.config.ts`. Run them with `npm run test:e2e`; the config starts the synthetic local Worker at `127.0.0.1:8787` and staff and owner Vite apps at `127.0.0.1:4193` and `127.0.0.1:4194`, using desktop and mobile Chromium projects. On Windows, if the temp directory is on a slow drive, set `TEMP` and `TMP` to a fast local disk before running Vitest or E2E tests.

`npm run check:all` is the canonical pre-review gate. It runs the local checks and full Vitest suite in sequence, stopping at the first failure.

Customer view guards (the bound prototype page at `/local/preview/site`): `npm run check:customer-view` is a static check of `workers/phase1-foundation/public/profile-assets/site` (no inline base64 images, minified Brotli budgets measured by `scripts/build-site-assets.mjs`, image caps, allowed font families, asset paths, plain stylesheet link, prototype hash). The static export (`scripts/export-local-publication.mjs`) runs the same minify step before fingerprinting, so published pages ship minified site JS and CSS; local wrangler dev and E2E keep serving the readable source. `npm run build:site-assets` writes the minified copy to `dist/profile-assets`. Known violations and budgets are in `scripts/customer-view-baseline.json`; they may shrink, never grow. `tests/e2e/customer-view.spec.ts` is the browser half: it taps the page at 390x844 on a 4x slower CPU (mobile-chromium project only), and each check that fails today is a `test.fixme` labelled with the port slice that fixes it. Run it with `npx playwright test -c tests/e2e/playwright.config.ts customer-view --project=mobile-chromium`. On Windows, set `NEXTAP_VITE_CACHE_DIR` to a folder outside the repo (for example `E:\nextap-tmp\vite`) first, because the default Vite cache under `apps/staff/node_modules/.vite` is locked.

Run from the repository root:

```sh
npm ci
npm run check:all
npm test
npm run test:unit
npm run test:integration
npm run test:recovery
npm run check:types
npm run check:lint
npm run check:architecture
npm run check:dependencies
npm run check:docs
npm run check:stories
npm run check:file-budget
npm run check:bundle-budget
npm run build
```

`npm test` runs the full configured Vitest suite. `test:integration` is a named convenience subset with an explicit filename list; it is not the full integration run. Recovery is separate: `npm run test:recovery` runs the dedicated `vitest.recovery.config.ts` against `phase1-local-backup-restore.test.ts`. `npm run test:unit` runs unit tests only. `npm run test:watch` starts Vitest interactively. `npm run build` typechecks and performs a Wrangler deploy dry run into `dist`; it does not deploy remotely.

Local data operations use Wrangler and the repository's synthetic fixture:

```sh
npm run db:migrate
npm run db:seed
npm run db:reset
npm run db:backup
npm run db:restore
```

These commands operate on local state. Inspect the relevant script before running reset/restore; do not point them at hosted data. `npm run dev` starts the local Worker through Wrangler. For manual UI checks, start it in one terminal and use the URL Wrangler prints:

```sh
npm run dev
```

For the staff and owner apps, run `npm run dev:staff` (Worker on 8789 and staff app on 5173) and `npm run dev:owner` (owner app on 5174). On Windows, if Vite fails with `EPERM ... node_modules/.vite`, set `NEXTAP_VITE_CACHE_DIR` to a folder outside the repo (for example `E:\nextap-tmp\vite`) before starting them.

There is no package script that runs the Phase 2 screenshot/viewport matrix, keyboard or accessibility audit, or performance budget measurements. Browser acceptance is a manual local or hosted exercise documented below and in the phase specifications/checklist. The current automated Chrome-backed tests cover focused public profile actions and public catalog UI behavior; they are not the full staff/owner/public browser journey suite.

## Phase 1 local domain and runtime

Run `npm run check:all`, then the separately configured `npm run test:recovery`. Tests use deterministic synthetic fixtures and actual migrations. Exercise domain behavior through Worker/API entry points with local D1/R2/KV bindings where applicable, including authorization, stale revisions, idempotency, publication, catalog constraints, schedules, media privacy, partial failure, cleanup, restore, and recovery. Unit tests support but do not replace binding-boundary tests.

For local operations, verify the fresh migration/seed path and local backup retention and restore behavior. Verify profile rendering and primary content/actions with JavaScript disabled in a browser. Local measurements do not establish Cloudflare static routing or CDN performance. Show the supplied Figma profile rendering and screenshots to the owner and record frame references and evidence links in traceability; screenshot capture alone is not owner review.

## Phase 2 local interface and browser acceptance

Run the full local suite and checks again after integration changes. Use `npm run dev` for manual browser journeys against the local Worker and synthetic bindings. Check staff, owner, public profile, catalog/cart, media, publication, scheduling, cards, and manufacturing flows as their interfaces become available.

Capture and inspect real browser screenshots against supplied Figma frames and at 390×844 and desktop widths. Check Arabic RTL and English LTR, JavaScript-disabled core profile reading, keyboard-only use and visible focus, touch interaction, accessible names/states and validation feedback, responsive behavior, empty/populated/loading/denied/error/stale/recovery states, and preview-to-publication parity. These checks have no complete automated package command today. Record each manual result and screenshot in traceability; do not imply that `npm test` covers them.

## Phase 3 staging and isolated production gates

Use the active [staging scenario checklist](PHASE_4_5_STAGING_E2E_CHECKLIST.md) for hosted browser and platform acceptance. On isolated staging with synthetic data, verify Access plus application authorization, Pages/CDN routing, private/public media, aliases, cards, schedules, analytics, manufacturing, rollback, backup/restore, and takedown. Prove the static-route condition with platform evidence and a positive control; cache headers or a warm browser cache alone do not prove Worker/data-service bypass.

Performance is a separate manual/platform gate, not a current npm script. Follow the PRD and Phase 3 specification for cold/warm paired samples at 390×844 under Slow 3G and 4× CPU, plus low-end Android validation. Record commit/build, route, viewport, device/network settings, compressed bytes, requests, LCP/TTFB, cache context, and raw samples. Measure catalog first entry and cached re-entry. Local browser results are not Cloudflare edge evidence.

After staging passes, verify isolated production resources and deploy the same accepted build/migrations only as authorized by the rebuild plan. Use synthetic smoke fixtures behind Access or unrouted previews; compare artifact checksums and configuration. Do not attach public DNS or route customer traffic. A skipped, mocked, unavailable, historical, or inconclusive result remains open.

## Regression and completion evidence

For each vertical capability, run focused tests and typecheck; after integration changes, run all callers and the complete `npm test` suite. Run recovery separately. Before Phase 1 or 2 exit, run the full local sequence above. For regressions, retain failing output and test IDs, fix the cause, and rerun the reproduction, affected callers, and full suite.

Record exact commands, exit status, test totals and skipped tests, screenshots and manual outcomes, deployment/resource identifiers, route/Worker invocation evidence, performance samples, restore/rollback results, and unresolved gates in traceability or the staging checklist. A test suite passing does not close manual browser or platform acceptance.

Production invitation delivery requires `OWNER_INVITATION_URL_TEMPLATE` (HTTPS with exactly one `{{token}}`), `INVITATION_TOKEN_ENCRYPTION_KEY`, `RESEND_API_KEY`, and `RESEND_FROM` in the deployment secret/configuration store. Local development uses dummy invitation preparation values; email delivery still requires a configured provider.

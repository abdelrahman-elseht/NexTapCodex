---
Status: current target architecture
Owner: NexTap Core engineering
Supersedes: none
Path globs: workers/**, infra/cloudflare/**, docs/ARCHITECTURE.md
Topic tags: cloudflare, architecture, publication, security
---

# Cloudflare target architecture

Status: active rebuild target

The [migration PRD](specs/NEXTAP_LANDING_DELIVERY_AND_SUPABASE_EXIT_PRD.md) defines product contracts and the [rebuild plan](REBUILD_EXECUTION_PLAN.md) owns execution order. Phase 1 establishes local service boundaries and an early Figma-backed profile rendering. Phase 2 builds the complete dashboard, owner, and public interfaces over those contracts. Remote deployment waits for full local acceptance in Phase 3.

## Runtime boundaries

### Public profiles and catalogs

- A publication service validates a page snapshot, resolves its registered design, verifies prepared media, generates canonical HTML/CSS and any required feature-scoped JavaScript, builds immutable media derivatives, and records a manifest with integrity hashes.
- Published profile HTML and media are served from R2 through a Cloudflare custom domain with Cache Everything and Smart Tiered Cache; publish purges changed URLs by URL. Never use `r2.dev`; do not deploy one Cloudflare Pages project per business.
- Edge time (owner decision 2026-12-16): guest pages cost $0 in R2 reads, so the CDN keeps every purged guest file a day. Pages (`b/<slug>`, `/free`, `/waiter`, `/en`, `/ar`), `b/404.html`, the plain shared scripts and `catalogs/<pageId>/current.json` carry `Cache-Control: public, max-age=60, s-maxage=86400` (`STATIC_PAGE_CACHE_CONTROL` in `domain/public-static-host.ts`; the `v` version files carry `max-age=0, s-maxage=86400`); hashed files and photos stay immutable. The edge honours this origin time, so no Cloudflare setting is needed beyond the Cache Everything rule that uses origin cache times. Every path that writes or removes one of these files purges its URLs: all page changes (publish, owner and scheduled republish, sold-out, tier change, rollback, availability, takedown, archive, slug change) write a `static_page_sync` row in the same D1 batch and then run `refreshStaticPage`, which purges the page's `b/<slug>`, `/free`, `/waiter`, `/v` and language URLs for every slug; the shared files and the 404 page purge from `storeSharedStaticFiles`; the catalog reference purges from `repairCatalogReference`. A failed purge is retried: the queue row (or the catalog `catalog_reference_reconciliation` row) stays, and the 5-minute cron (`scheduled-work.ts`: `refreshQueuedStaticPages`, `repairCatalogReference`) syncs and purges again; a shared-file purge that failed is kept in the Worker's memory and repeated on the next publish. A file stored under an older policy is written again at the page's next sync. Test of each path: `tests/integration/phase1-edge-purge.test.ts`.
- On the static host the URL path is the `PUBLIC_OUTPUT` key (`domain/public-static-host.ts`): `b/<slug>` for every slug of a live page (canonical and alias) and its free-item page `b/<slug>/free` (rendered at the same sync from the live publication's name, logo and colours, with a hash-based CSP `<meta>`; the reward's wording comes from the card call), its second-language page `b/<slug>/en` or `b/<slug>/ar` (`b/<slug>` itself is in the language the owner chose for guests first; the second page only when the owner turned the language switch on: the live publication's own second page, named by its manifest's `languagePage`, verified by SHA-256 and copied by `domain/public-static-language.ts`; removed when the switch goes off), its waiter scan page `b/<slug>/waiter` (tier 2 and up with a menu: the live page's menu, offers and charges in the café's look, CSP in a `<meta>` and in the object's metadata, script `profile-assets/waiter.js`), `media/<publicId>.<avif|webp>`, the hashed `profile-assets/site/*` files, `catalogs/<pageId>/current.json`, and the plain `sw.js`, `profile-assets/profile-sw-routing.js`, `profile-assets/waiter.js` and QR script, plus `b/404.html` (the bilingual not-available page, `profile-ui/site/not-found-page.ts`, for the host's 404 response; a missing second-language address redirects to `b/<slug>` in the Worker, see `infra/cloudflare/README.md`). Every change that alters what `b/<slug>` should hold (publish, rollback, availability, page or business archive, slug change) queues the page in `static_page_sync` in the same D1 batch, refreshes it in the request, and purges only that page's `/b/<slug>`, `/b/<slug>/free` and `/b/<slug>/waiter` URLs (plus `/b/<slug>/en` or `/b/<slug>/ar` when one exists or just went away); the cron repairs rows left by a failed refresh. Purge runs only when `PUBLIC_PROFILE_ORIGIN`, `CACHE_PURGE_ZONE_ID` and the secret `CACHE_PURGE_API_TOKEN` (purge permission on that zone only) are set.
- Menu changes reach a page that is already open at no server cost (owner decision 2026-12-16). Every published guest page carries a menu version `v` in its site data (`profile-ui/site/site-version.ts`: 14 hex characters hashed from the data block, so the same menu keeps the same version, and a price, a sold-out mark or any other data change moves it). The static host writes that token to a version file beside each page, `b/<slug>/v` (and `b/<slug>/en/v` or `b/<slug>/ar/v` for a second-language page, which has its own data and so its own version), a few bytes, `Cache-Control: public, max-age=0, s-maxage=86400` (`domain/public-static-version.ts`; the CDN keeps it a day, so R2 is read about once per page per day, inside the free reads; written after the page in the same sync, purged with the page's other URLs, so a publish and the owner's sold-out republish both move it). The page's lazy `menu-refresh.js` (loaded by `catalog-data.js` on the first tap of an item or the cart tab, never in the first load) reads that file, at most once a minute and when an item or the cart opens or the tab becomes visible again. The file is a static path (`/b/...`, not `/api/...`): the browser revalidates it against the CDN and gets a 304 or the new token with no Worker run and no D1 query, and the service worker passes it through (`profile-sw-routing.js` classifies it as `pass`, so it is never answered from a saved copy). Only when the token differs does the page fetch its own HTML again (cache-respecting, so the CDN answers), read its `nextap-site-data` block, map it with `SiteCatalogData.map` and patch prices, sold-out marks and choice marks into catalog.js's `PRODUCTS` objects in place; changed cards, an open item window and the cart repaint from those objects (a sold-out cart line leaves the total through `SiteCartOrder.isValidLine`), a "Menu updated" note shows, and the cart, scroll and open windows stay. A page published before this has no `v` and never checks. Locally the Worker stands in for the host with a one-read route (`routes/domain.ts`); hosted staging reads the same key from R2 (`domain/public-static-serve.ts`). Tests: `tests/integration/phase1-menu-version.test.ts`, `tests/unit/site-menu-refresh.test.ts`, `tests/unit/site-version.test.ts`.
- The five-minute cron (`scheduled-work.ts`) runs scheduled transitions, then catalog pointer repairs, then static page repairs, and counts its own subrequests (`domain/subrequest-budget.ts`). It stops at 90% of the plan's per-invocation limit (`CRON_SUBREQUEST_LIMIT`, set to the paid plan's 10,000 in `wrangler.jsonc`; unset = free plan's 1,000 to Cloudflare services and 50 to the internet), puts back unstarted transitions as `pending`, and leaves the rest queued for the next run. A claim older than 15 minutes (`page_schedule_work.claimed_at`) is taken again, so a run killed mid-way cannot leave an offer stuck.
- Staging is set up the same way on `staging.nextap.services` (R2 custom domain of its public bucket, Worker route for `/api/*`, cache rule for `/b/*` with origin cache times, WAF rule for the guest paths, purge token), by `scripts/ops/staging-hostname.mjs` ([STAGING.md](../infra/cloudflare/STAGING.md#staging-hostname)); `cf-cache-status` on a `/b/` answer shows a hit or a miss.
- Production setup still needed on Cloudflare (not done in code): the R2 custom domain on `PUBLIC_OUTPUT` with Cache Everything for `/b/*`, a Worker route for `<host>/api/*` (pager, Wi-Fi forms and the free-item page's card call; the free-item page itself is a static file under `/b/`, so it needs no Worker route), and a WAF rule that allows only `/b/`, `/media/`, `/catalogs/`, `/profile-assets/`, `/publications/*/wifi-qr/`, `/sw.js` and `/api/` on that host. Without the rule the custom domain would also serve every key under `publications/`, including old versions' HTML, by guessable URL.
- Warm `/b/{slug}` reads resolve to static content without Worker, D1, KV, Supabase, or application-origin execution. KV is limited to an explicitly allowed fallback route and can never authorize visibility, slug ownership, or card state.
- Public pages are complete when delivered. Core profile content and primary actions work with JavaScript disabled. Catalog filtering/cart features may use small local JavaScript because their accepted flows require interaction.
- The pager hot path is one Worker request; see the [pager and Wi-Fi efficiency spec](specs/NEXTAP_PAGER_WIFI_EFFICIENCY_SPEC.md). Since Phase 3 each page's orders live in its order book, a Durable Object per page owned by the staff Worker (`order-book-object.ts`, rules in `domain/order-book.ts`): an order writes no D1 row and stores keys only, no item, name or number; each night the object writes the page's order totals to D1 (`page_order_days`) and removes rows past retention.
- Tap counter (Phase 3 task 5, `domain/taps.ts`; since the 2026-12-14 tier plan only tier 3 and 4 pages, which count every button and menu item): the page sends one tap summary to `/api/taps` when the guest leaves; the Worker writes it to Analytics Engine as one data point (up to 20 buttons or items packed in its blobs and doubles, a second point only past 20; since 2026-12-15, for cost) with no D1 on that request, the hourly cron adds up each finished local day into D1 (`page_tap_days`) through the Analytics SQL binding (one query per packed slot until an empty slot, plus one for the older one-key points, each sum weighted by `_sample_interval`), and the owner report reads only D1. Each environment writes its own dataset.
- Accepted offline tradeoff: online visits always fetch fresh profile HTML and a network 404/410 purges its saved copy. Offline visitors may see a saved copy up to seven days old until they reconnect.
- Public caching, invalidation, historical-slug output, deactivation, rollback, and takedown follow the PRD freshness bounds. Publication activates only after every artifact and reference is verified.

### Staff administration

- Staff UI assets are compiled to static files and served by a dedicated Cloudflare Worker with only staff bindings and configuration.
- Cloudflare Access restricts admission to the staff host. The Worker verifies the Access identity and enforces the current D1 staff identity, active status, and capability on every operation.
- The dashboard is the business-profile factory. Staff create business and branch records, set up profile templates/modules, edit drafts, assign cards, inspect preview, publish, operate schedules, manage owner-service grants, and run manufacturing workflows.
- Keep business identity, page/template state, and business-wide brand settings as distinct concepts. Template choice is page-scoped; the canonical palette and shared assets are stored in the business-wide `business_brand_settings` record. A branch's default IANA timezone is stored on `business_pages.timezone` and defaults to `Africa/Cairo`. Schedules retain their own timezone snapshots and absolute UTC instants when the branch default changes.
- A staff plan tier change (`PUT /admin/businesses/:id/plan-tier`) republishes every live page of the business in the same request (`domain/plan-tier-republish.ts`), so the static copies (`b/<slug>`, `b/<slug>/waiter`, `b/<slug>/free`) follow the new tier at once. The pager's phone list follows within its 60-second cache.
- The dashboard's preview and publication use the same profile factory/template implementation. Demo Figma data illustrates a template and never becomes the default business record.
- Figma-backed profile rendering is the early local visual checkpoint. The full dashboard and owner workflows follow local service acceptance so their forms and actions map to stable domain/API contracts.

### Owner service

- Owner UI assets and API run on a separate host and Worker, with isolated bindings, secrets, Access audience, and deployment lifecycle.
- Owners sign in with a one-time code the app emails them (`routes/owner-sign-in.ts`, Phase 3 task 4), which sets a host-only session cookie; Cloudflare Access is for NexTap staff only. Application authorization independently verifies the owner identity, active membership, page grants, capabilities, service enablement, revisions, and module assignment.
- Owner drafts remain private until publication activation. Audit and idempotency records commit atomically with D1-owned mutations. Media stays private until publication verifies the public derivative.
- Catalog/cart sends the order to the business for confirmation through the page's order book (above). It is not payment processing or an inventory reservation.

### Data and object storage

- D1 stores canonical mutable businesses, pages, drafts, aliases, identities/grants, cards, schedules, audit, and publication pointers/manifests as required by the [data model](DATA_MODEL.md).
- R2 private buckets store incoming originals and unpublished source media. R2 public storage contains verified immutable derivatives and publication artifacts.
- KV may accelerate bounded lookup fallback only. It is never authoritative and never changes the public static hot path.
- External object operations do not share a D1 transaction. Use stable operation IDs, integrity manifests, staged uploads, conditional D1 activation, cleanup, and reconciliation for partial failures.
- Keep persistence adapters focused on relational reads/writes and constraints; put authorization, validation, revision fencing, and workflow invariants in domain/application services. Route capabilities define admission, while sensitive domain mutations must still enforce their own capability so they remain safe when called through another route.
- Menu & Ordering remains a separate system. Core stores the approved link switch and renders `/b/{slug}/menu` without a synchronous Menu API dependency.

## Local, staging, and production parity

- Wrangler is the target local runtime. Local requests use the same Worker entry points and asset bindings as staging, with local D1/R2/KV data and synthetic fixtures.
- Development, staging, and production use one codebase and build artifact. Environment-specific Worker bindings, resource IDs, hostnames, Access applications, and secret values are supplied by configuration.
- Staging exception: hosted staging (`app-host.ts`, [STAGING.md](../infra/cloudflare/STAGING.md)) has no R2 custom domain, so its staff Worker serves `/b/*`, `/media/*` and the other public paths from `PUBLIC_OUTPUT` on workers.dev, and both staging Workers share one D1, R2 and KV. A warm `/b/` read there runs the Worker; that is for acceptance only. Production keeps the static host above and must not copy this shape.
- Resource inventories must be verified through the authenticated Cloudflare account before reuse. Existing scratch and acceptance resources are not assumed to be clean or production-safe.
- Access to Cloudflare data (owner's rule, 2026-12-14): Cloudflare keys live only as GitHub environment secrets (`staging`, `demo`), never in chat or the repo. Read-only checks (for example counting rows on staging) may use the Cloudflare connector. Anything that writes, and anything that must be on record (a restore drill, the nightly totals check), runs as a GitHub workflow job with that environment's secret: on the demo branch for the demo; for staging, a job added to `release/staging` by a PR the owner merges, then run with Run workflow. `production.yml` is never run by an agent. Steps: [RELEASE.md](../infra/cloudflare/RELEASE.md).
- After staging acceptance, provision isolated production resources and deploy the same application release with synthetic test data using environment-specific bindings and credentials. Do not route public DNS or customer traffic. Customer-data import and traffic cutover are follow-up work.

## Source of truth

Use the [migration PRD](specs/NEXTAP_LANDING_DELIVERY_AND_SUPABASE_EXIT_PRD.md) for required behavior, the [data model](DATA_MODEL.md) for entities/invariants, the [CODEBOOK](../CODEBOOK.md) for domain terms, the [stories](specs/USER_ADMIN_STORIES.md) for customer/admin outcomes, and the [testing guide](TESTING.md) for evidence. Record material implementation choices in the relevant module and a concise decision entry only when the choice changes a target contract.

## Change recipes

### Public profile section
- Add profile markup under `workers/phase1-foundation/src/profile-ui/site/` and its CSS/JS/images under `workers/phase1-foundation/public/profile-assets/site/`.
- Keep prototype section structure and asset use in step with the owner editor in `apps/owner/screens/live-editor/editors/section-editor.tsx`.
- Update bridge labels in `workers/phase1-foundation/public/profile-assets/editor/editor-bridge.js`; follow the owner's design prototype.
- Follow the [site renderer](../workers/phase1-foundation/src/profile-ui/site/INDEX.md) and [site assets](../workers/phase1-foundation/public/profile-assets/site/INDEX.md) boundaries; add/update page and editor integration coverage, then run `npm test`.

### Owner endpoint
- Add the route in `workers/phase1-foundation/src/routes/owner*.ts`; validate request data at the boundary with Zod.
- Reuse domain rules in `workers/phase1-foundation/src/domain/`; authorize with `authorizeOwnerPage` and preserve revision fences such as `x-owner-grant-revision`.
- Add the client call in `apps/owner/api.ts`; keep route admission and domain mutation authorization aligned.
- Follow the [route](../workers/phase1-foundation/src/routes/INDEX.md) and [domain](../workers/phase1-foundation/src/domain/INDEX.md) boundaries.
- Add/run an integration case under `tests/integration/` for authorization, validation, and revision conflicts; run `npm test` (`test:integration` is a fixed subset and will not pick up new files).

### D1 schema change
- Add a new append-only migration under `infra/cloudflare/d1/migrations/` and update its [index](../infra/cloudflare/d1/migrations/INDEX.md); never edit an applied migration.
- Update [`docs/DATA_MODEL.md`](DATA_MODEL.md) and [`infra/cloudflare/d1/SCHEMA_DECISIONS.md`](../infra/cloudflare/d1/SCHEMA_DECISIONS.md) for the resulting contract.
- Update `tests/fixtures/phase1-d1/seed.sql` when the fixture needs the new schema/data; follow its [index](../tests/fixtures/phase1-d1/INDEX.md).
- Add/run focused coverage under `tests/integration/` (see [integration index](../tests/integration/INDEX.md)); run `npm test` (`test:integration` is a fixed subset and will not pick up new files).

### User-facing string
- Public-page markup and prototype copy live in `workers/phase1-foundation/src/profile-ui/site/`; shared view-model types live in `profile-view-model.ts`.
- Owner-app copy lives with its UI in `apps/owner/`; staff-app labels live in `apps/staff/features/staff-labels.ts`.
- Keep English and Arabic copy together where the feature defines it; save Arabic as UTF-8.
- Run `npm.cmd run check:encoding` after editing copy.

### Before review
- Run `npm run check:all` (types, lint, architecture, docs, file budget, encoding, stories, full Vitest suite); run `npm run test:e2e` too when a browser flow changed.
- Record or consult known issues through [`docs/known-issues/INDEX.md`](known-issues/INDEX.md); open only the matching record.

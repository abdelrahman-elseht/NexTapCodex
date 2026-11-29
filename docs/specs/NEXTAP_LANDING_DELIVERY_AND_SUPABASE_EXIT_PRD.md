---
Status: approved-scope / active Cloudflare migration target; Phases 3 and 4 administratively closed by owner direction on 2026-11-22 with technical evidence gaps carried into final migration recheck; Phase 2 local implementation in progress; Phase 4.5 Parts 2–7 local implementation complete with focused catalog, publication, renderer, scheduler, and owner-publication checks passing plus mocked mobile/desktop E2E; Part 8 staging acceptance, real owner activation, production migration, and cutover incomplete
Owner: abdelrahman-elseht
Supersedes: none
Path globs: ["src/app/b/**", "src/lib/business/**", "src/lib/cards/**", "src/lib/media/**", "workers/**", "infra/cloudflare/**", "supabase/**"]
Topic tags: migration, cloudflare, landing, database, media, cards
---

# NexTap Landing Delivery and Supabase Exit

**Status:** Active migration direction; Phases 3 and 4 were administratively closed by owner direction on 2026-11-22 with technical evidence gaps carried into final migration recheck; Phase 2 local implementation is in progress; Phase 4.5 Parts 2–7 local implementation is complete with focused catalog, publication, renderer, scheduler, and owner-publication checks passing plus mocked mobile/desktop E2E; Part 8 isolated staging acceptance, real owner activation, production migration, and cutover are incomplete
**Owner:** abdelrahman-elseht  
**Date:** 2026-11-12  
**Scope:** NexTap Core business profiles, internal administration, cards, and media. The Menu & Ordering application remains a separate product.

> This PRD supplies the Cloudflare target contracts. The [rebuild plan](../REBUILD_EXECUTION_PLAN.md) governs implementation order and the current staging release boundary. Phase implementation status below describes the prior work. Production deployment and source-data migration are follow-up work.

## Executive Brief

NexTap business pages are simple mobile profiles, but the current public route renders dynamically through Vercel and reads published data from Supabase. In a fresh Chrome profile on Slow 3G with 4× CPU slowdown, `/b/abdelrahman` measured 10.88 seconds LCP and 2.17 seconds TTFB. The reported real-world visit was about 16 seconds. The current request returned `Cache-Control: private, no-cache, no-store`, and Vercel reported a cache miss.

This project replaces Supabase across the Core application while making published profiles static at the point of delivery. D1 will hold canonical mutable admin records; business rules and authorization will live in application code; R2 will hold immutable publication output and public media; KV will cache slug/version lookups only on fallback paths. A warm profile request must be served as a static/CDN response without a database query or Worker execution. Existing profile, card, QR/NFC, contact-download, and media URLs must keep working through a zero-downtime migration.

## Problem

**Customer problem:** A customer opening a business profile from a QR code, NFC card, or shared link waits too long to see basic business information and contact actions, especially on a weak mobile connection.

**Business problem:** Public pages depend on a dynamic application route and Supabase. The internal team also depends on Supabase Auth, Postgres RPCs and RLS, and Supabase Storage for administration, publishing, cards, and media. NexTap wants to operate this product on Cloudflare while keeping public delivery fast, affordable, and independent of database availability.

The available evidence points to both origin and asset delays. In the cold synthetic run, TTFB was 2.17 seconds. The 58 KB cover image was the LCP element and took 6.12 seconds to download. The page transferred approximately 355 KB across 32 requests, including about 157 KB of JavaScript and 75 KB of fonts. Compressed HTML was about 7.3 KB, already under the proposed 15 KB budget. Replacing the database alone will not address the image and request waterfall.

## Why Now

- The current public business route is dynamic and does not have a public CDN cache policy.
- Warm browser caching improved FCP from 7.20 seconds to 2.27 seconds, but TTFB remained about 2.16 seconds because the HTML was still uncached.
- Current managed media is routed through a Next.js endpoint with a 60-second cache policy, cookie/router variation, and observed Vercel cache misses.
- The AVIF upload path accepts AVIF, while the current publication media registration logic excludes AVIF paths. The migration must correct this contract and verify it with real files.
- The current product already has immutable publication snapshots and stable card tokens. Those concepts can be retained while moving ownership to D1 and R2.

The performance run is one synthetic lab sample, not a field percentile. The first phase will repeat it across representative profiles and devices before the release target is treated as a production SLO.

## Audience and Core Journeys

**Business customer:** Opens `/b/{slug}` or scans/taps a card. Sees the business identity, hours, and primary contact actions immediately; follows phone, WhatsApp, directions, reviews, menu, payment, or social links.

**NexTap internal admin:** Creates or edits a business and its pages, previews unpublished work, publishes changes, manages branches, cards, batches, assignments, exports, and media. Business owners do not directly administer these pages.

**Manufacturing operator:** Uses batch exports, QR assets, and NFC manifests. Permanent card tokens must continue resolving to the current active page.

**Menu customer:** Follows a menu link from the profile to the separately deployed Menu & Ordering application. The profile renderer does not query Menu data or call the Menu Worker.

## Goals

1. Make public profile visits independent of Supabase and database availability.
2. Serve a warm profile request as static/CDN content without running application code for that request.
3. Remove Supabase Auth, database, RPC, RLS, and Storage dependencies from NexTap Core after migration and rollback gates pass.
4. Preserve published profile behavior, existing URLs, QR/NFC tokens, media references, contact downloads, and internal admin workflows.
5. Support 100 to 10,000 businesses without introducing a database query into the public profile path.
6. Make routine publication, slug changes, deactivation, rollback, and media updates operationally measurable.
7. Connect to the Menu product using a published availability flag and stable URL/identifier, with no runtime dependency between the products.
8. Give business owners monthly reports of daily total profile visits and repeated action counts without identifying individual visitors.

## Non-Goals

- Rebuilding Menu & Ordering, its authentication, its database, or its ordering flows.
- Tracking unique visitors, individual browsing history, or visitor identities. Aggregate visit and action totals are in scope; their collection and report delivery belong to Phase 3.
- Enabling owner service before Phase 4.5 acceptance or for a business whose owner-service switch is off.
- Replacing all Vercel-hosted NexTap marketing pages unless needed to preserve routes or DNS behavior.
- Introducing D1 sharding, Redis, Durable Objects, or another database without measured evidence that the selected design cannot meet its gates.
- Claiming that the migration alone fixes the reported 16-second visit; image delivery and client payload must also meet the performance gates.

## Product and Architecture Principles

- The published profile is a read model generated when content changes, not rendered from drafts on each visit.
- D1 is the authority for mutable business, page, slug, card, and admin state. D1 stores constraints and indexes; business rules do not live in SQL procedures or triggers.
- KV is a non-authoritative cache for slug/version data on Worker fallback paths. A direct static/CDN hit does not consult KV. KV must not control revocation, card status, or canonical slug ownership.
- D1 stores each immutable, validated publication snapshot. In Phase 3, the publisher generates the canonical public HTML artifact from that snapshot and records the artifact's byte length and SHA-256 in its manifest; the HTML and verified public media are immutable R2 objects. JSON in R2 is not a substitute public delivery artifact. The owner selected direct R2 delivery for verified public media derivatives, prepared before publication with no request-time image transformation. Phase 3 staging may use the bucket's `r2.dev` hostname; verify the production `media.nextap.services` custom hostname, TLS, caching, and purge behavior in Phase 5 before production traffic. The exact object-key layout remains a Phase 3 implementation choice and must be verified in isolated staging.
- Public HTML and media use Cloudflare static/CDN delivery. The Workers Cache API alone does not satisfy the warm-hit requirement.
- Drafts, originals, credentials, admin endpoints, and private exports are not public cache content.
- Arabic RTL and English LTR remain supported. Public content and primary actions remain usable without JavaScript.
- Existing public URLs stay valid. Every historical direct-profile slug remains a resolving alias to its original page indefinitely and is never reassigned.
- Owner mutations require active D1 business membership, page grants, current capability and module-assignment revisions, and the per-business owner-service flag. Cloudflare Access authentication alone does not authorize a business operation.

## Success Measures

The “baseline” column is the single synthetic test from 2026-11-12. Targets below are proposed release gates and must be validated on repeated runs and representative real devices before production rollout.

| Measure | Baseline | Proposed release gate |
| --- | --- | --- |
| Cold LCP, 390×844, Chrome Slow 3G, 4× CPU | 10.88 s | p75 at or below 5.0 s |
| Warm LCP, same lab profile | Not separately measured | p75 at or below 3.0 s |
| Public HTML TTFB | 2.17 s cold and warm | p75 at or below 500 ms on the published static route |
| Profile HTML response | `no-store`, Vercel `MISS` | Published static Pages/CDN delivery; zero Function/Worker invocations and zero D1/KV/Supabase/NexTap application-origin access on the warm profile path. Do not require a per-response cache-tier header. |
| Compressed HTML | 7.3 KB | At or below 15 KB; no regression from current page |
| Requests before/through LCP | 32 total | At or below 15, with no third-party requests |
| Mobile cover derivative | 58 KB; 6.12 s download | At or below 35 KB for the tested mobile size, subject to image-quality review |
| First-load JavaScript | About 157 KB across 11 resources | No hydration needed for core profile content/actions; defer optional interactions until needed |
| Public DB access | Supabase RPC on dynamic route misses | Zero D1/Supabase access on all profile visits |
| Data/URL parity | Approved functional fixtures and exported migration manifest | Active pages, aliases, card states, contact files, and media references satisfy the same user-facing contract |
| Rollback | Existing Vercel/Supabase deployment | Keep a 30-day recovery target and rehearse restoration, accounting for Free-plan pause behavior |

Additional field measures: p75 FCP/LCP/INP/CLS, image bytes before LCP, Worker invocations by route, publish-to-visible time, card deactivation time, error rate, 404/alias rate, D1 read/write load, and monthly R2/KV/Worker usage. Measure edge cache-hit ratio and cache-miss rate only when the selected route exposes reliable aggregate telemetry; they are diagnostic metrics, not per-response acceptance gates. No monthly cost total is asserted until traffic and retention are measured.

## Product Requirements

### Public Profiles

**P0** The stable `/b/{slug}` URL returns a complete published page with metadata, business identity, enabled sections in saved order, and primary actions.

**P0** A warm profile request is served as static/CDN content. It does not execute a Worker, query D1/KV/Supabase, or invoke an application origin. The Phase 0 routing spike must prove this on the isolated custom hostname. Its synthetic `/menu/*` fixture tests path coexistence only; the approved profile link is `/b/{slug}/menu`, whose behavior is verified in Phase 3.

**P0** Public profile content preserves the existing feature set: cover/logo, name/category/tagline, phone and WhatsApp, location and hours, reviews, social links, externally provided payment information, services, gallery, branches, and the current interactive payment details. No page implies NexTap processes payments.

**P0** A page may include ordered FAQ question/answer items, service or featured-item cards with an optional image and safe CTA, an ordered image gallery, and manually authored testimonials. These are business-provided content, not independently verified reviews. Core content remains usable without JavaScript.

**P0** Core content and links work without client-side hydration. Optional interactions may load a small script on user action, but must not delay the first content render.

**P0** Unknown, unpublished, inactive, or invalid slugs return a branded recovery state and reveal no draft or internal data.

**P0** The public page supports Arabic RTL and English LTR, touch-sized actions, keyboard focus, and the supported viewport range from 320 px through desktop widths.

### Aggregate Business Analytics

**P0** Monthly per-business reports include daily total profile views and repeated WhatsApp, phone, and directions action counts, plus a comparison with the previous month. Do not calculate unique visitors or retain per-visitor records.

**P0** Profile views must remain on the static/CDN path without a tracking script, synchronous D1 write, or Worker execution. Action collection may use a separate best-effort signal that never delays rendering or navigation. Select the provider and collection design only after Phase 3 staging verifies accuracy, delivery, retention, account availability, and cost.

### Publishing and Freshness

**P0** Publishing validates a complete draft, verifies media, writes a new immutable publication version, and only activates it after all referenced output exists.

**P0** The publication manifest records byte length and SHA-256 for the immutable HTML artifact and published media derivatives. Verify their bytes before activation and during recovery. Missing media is tolerated only for an inactive historical publication when the bytes were deleted under the approved replacement policy.

**P0** Failed publication leaves the previous live version available. A rollback can reactivate a prior immutable publication without rebuilding source content.

**P0** Routine publication and slug changes become visible within five minutes. Slug changes create a new canonical route and preserve every prior direct-profile URL as a static page at that exact historical slug indefinitely, including after cutover. This avoids an additional redirect request for QR/NFC visitors. Never expire or reassign a historical slug. Takedown becomes visible within one minute.

**P0** Unpublish/deactivation has an owner-approved maximum stale period of three minutes; takedown remains limited to one minute. D1 is authoritative; a stale KV value must not keep an inactive or deleted profile live beyond the applicable limit.

### Menu Directory Integration

**P0** The published profile contains a boolean `has_menu` value controlled by NexTap Core admin, plus the stable Core business identifier and current slug required by the Menu integration.

**P0** When `has_menu` is true, the profile renders a normal link to `/b/{slug}/menu`. When false, no menu action appears. The Menu page remains a separate product and is not part of this migration.

**P0** Profile rendering makes no request to Menu storage, APIs, authentication, or Worker. Menu route and asset routing must coexist with `/b/{slug}` on the shared hostname.

### Media and Contact Files

**P0** Public media is delivered from `media.nextap.services` backed by R2/CDN with content-hashed immutable names. Public cache responses do not vary by cookies or Next.js router headers.

**P0** Uploads are validated from file bytes and bounded by file size, dimensions, pixel count, and supported format. Public derivatives are optimized for mobile display; private originals and draft uploads remain private.

**P0** WebP is the default compatible output. AVIF is retained only where browser coverage, content type, fallback, and real-device decode tests demonstrate value. Existing AVIF publication gaps are corrected.

**P0** Replacing an image in a saved draft does not delete the published image. After the replacement publication is written, verified, and active, delete the old image and derivatives when no active publication references them; cleanup is idempotent and verifies removal. Replaced image bytes are not retained for backup or rollback. If rollback selects a snapshot whose image was deleted, omit that image, preserve the remaining content/actions, and prompt the admin to request a replacement.

**P0** “Add to Contact” preserves `/b/{slug}/contact.vcf` and `/c/{token}/contact.vcf` behavior. Files contain only published contact fields, use valid VCF syntax and UTF-8, and use suitable attachment/cache headers.

### Cards and QR/NFC

**P0** Preserve both existing QR/NFC URL forms: token routes (`/c/{token}`) and direct-profile routes (`/b/{slug}`). Token routes retain their token and resolve active assignments to the current eligible published page; unassigned, inactive, invalid, and disabled cards show the existing branded unavailable state. Direct-profile URLs have no token mapping, so their original slug remains the canonical slug or an alias to that same business page indefinitely, including after cutover. Never expire or reassign a historical slug to another business.

**P0** Admin card workflows preserve search, batch creation, QR previews, ZIP/CSV exports, assignment/reassignment, deactivation, assignment history, and copyable NFC/QR links.

**P0** Card deactivation is visible within one minute; reassignment is visible within five minutes. KV is not the sole authority for a card status transition.

### Internal Administration and Data

**P0** The internal team can create businesses/pages, edit settings and ordered sections, preview drafts, publish, manage branches, upload images, and inspect current publication state.

**P0** Admin authentication remains restricted to authorized NexTap staff through Cloudflare Access on the dedicated `admin.nextap.services` hostname and an approved identity provider. Application-level authorization still determines which admin actions each authenticated staff member may perform. Sign-out, MFA/recovery expectations, and denial of non-admin users must be verified in staging. Create the Access application and record its generated audience only after the admin route is established in staging.

**P0** D1 is the canonical mutable store for businesses, pages, drafts, slug aliases, cards, assignments, audit records, and publication metadata. Application services own authorization and business rules.

**P0** No workflow depends on Supabase Auth, Postgres, RPC, RLS, or Storage after final cutover. Data export/import is idempotent and repeatable until the final reconciliation.

## Phased Delivery Plan

Each phase has an exit gate. Do not route production traffic to the next phase while a gate is failing. Calendar estimates are intentionally omitted; phase completion depends on evidence, not a guessed duration.

### Phase 0 — Baseline and Routing Proof

**Outcome:** Confirm the performance cause and prove the route architecture before migration work enters production.

**Work:** Repeat cold/warm measurements on multiple representative profiles (large cover, no cover, gallery, Arabic, menu-enabled), capture an actual low-end Android/local mobile-network run, and measure page, media, and card flows. Build disposable Cloudflare routes and objects to test static delivery for `/b/{slug}`, direct media delivery, cache purge, slug updates, the synthetic `/menu/*` path-coexistence fixture, and actual Worker invocation counts. The synthetic fixture does not prove the profile's `/b/{slug}/menu` link behavior.

**Exit gate:** A warm `/b/{slug}` request on the isolated custom hostname is served as documented static Pages content with no profile Function/Worker invocation and no D1/KV/Supabase or NexTap application-origin access. The synthetic `/menu/*` fixture confirms separate-path coexistence only; Phase 3 verifies the actual `/b/{slug}/menu` profile link. If static profile delivery cannot be proven, pause and resolve the route design with the product owner before choosing a weaker guarantee.

### Phase 1 — Cloudflare Environments and Data Contract

**Outcome:** Prepare isolated development and staging resources and document production readiness without altering production resources, routing, data, or configuration.

**Work:** Define D1 schema and application-level authorization boundaries; create D1, R2, and KV resources for development and staging; document the production resource/readiness plan; establish private/public media separation, service bindings, secrets, backups, logging, rate limits, and deployment gates. Define publication schema/version, `has_menu`, stable business identifier, slug aliases, contact projection, and card-state contracts.

**Exit gate:** Development and staging bindings are isolated, and the production readiness plan is reviewed; no production resources, bindings, DNS, data, routes, or configuration are changed. Backup coverage matches every schema-discovered application table and the exact migration set. Representative restore is rehearsed with artifact byte-length/hash verification, active-media hash checks, and the approved missing-media exception for inactive historical publications, meeting the approved RTO of at most four hours and RPO of at most 24 hours. Migrations are repeatable; schema and URL contracts have owner approval.

### Phase 2 — D1 Migration and Internal Admin Replacement

**Outcome:** The NexTap internal team can operate Core data without Supabase.

**Work:** Inventory the business outcomes, authorization rules, records, card history, media metadata, and exports that must survive migration. Use the old schema and service behavior as migration reference material; do not mechanically port every RPC, policy, or database test. Import data to D1, gate the internal admin app with Cloudflare Access, retain application-level authorization for admin actions, and implement business logic in application services. Preserve required transactional behavior with short D1 transactions and idempotency; keep database constraints for integrity, not business procedures. Validate imports with approved manifests, counts, checksums, and focused functional fixtures. Reconcile card identities, tokens, serials, current assignments/statuses, and history here; Phase 4 owns card lifecycle operations and manufacturing exports. For interim staging migration, eligible business/page draft data may be imported inactive with no publication pointer. Phase 2 admin prepares private, immutable publication candidates bound to the saved business/page revisions; Phase 3 creates and verifies their HTML/media artifacts and activates a real publication. Defer legacy publication rows and media-reference rows until Phase 3 generates and verifies the real HTML and media artifacts; do not fabricate `verified_at` or claim artifact/media integrity before verification.

**Exit gate:** Business/page edits, preview/publish administration, branch handling, user authorization, audit history, and card identity/assignment/history migration pass isolated staging tests. Cross-tenant authorization tests pass. Imported data has no unexplained mismatch, and restore succeeds. Card assignment/reassignment, activation/deactivation, batch operations, and manufacturing exports are Phase 4 acceptance, not Phase 2 exit gates.

### Phase 3 — Static Publication and CDN Media

**Outcome:** Profiles and media are generated at publish time and served without a per-visit application path.

**Work:** Generate immutable HTML/snapshot versions and optimized image derivatives before publication. Publish a static page at each canonical and historical `/b/{slug}` path so old QR/NFC links need no redirect. Deliver verified public derivatives directly from R2; do not transform images on public requests. Use the staging bucket's `r2.dev` hostname for Phase 3 browser and privacy tests without adding a separate test domain or changing production nameservers. Before Phase 5 sends production traffic, attach `media.nextap.services` to R2 and verify its DNS, TLS, caching, and purge behavior. Set long immutable cache policies for hashed objects and short explicit freshness/purge behavior for mutable page URLs. Implement VCF output and the `/b/{slug}/menu` link contract. Correct AVIF registration and fallback tests. Render FAQ, service/featured-item cards, gallery, and manually authored testimonials in saved order. Keep core content usable without JavaScript; use lightweight native scrolling/disclosure behavior where interaction is needed. Validate an analytics design that produces the approved aggregate reports without changing static view delivery or blocking actions.

**Exit gate:** Staging verifies every existing and optional profile section, canonical and historical URL, image format, contact file, language, payment interaction, and menu state, including JavaScript-disabled content and accessible touch/keyboard interaction. Historical slugs return the page directly at the same path. Public derivatives are fetched directly from the staging R2 `r2.dev` hostname with no media Function/Worker, and anonymous requests cannot access private originals. The documented Pages static route and positive-control evidence show no profile Function/Worker or application-origin access. Do not require `CF-Cache-Status`, `Age`, or another per-response cache-tier signal. The production custom hostname is a Phase 5 pre-traffic gate. Performance evidence reports HTML, JavaScript, CSS, font, request, and image bytes before LCP and after gallery scrolling under the approved mobile network/CPU profile, and checks existing PRD budgets on representative and fully populated profiles. Aggregate analytics accuracy, repeat-action counting, report comparison, and best-effort click delivery are verified without changing the warm static path. Rollback to the prior publication is demonstrated with deleted-media omission and re-upload guidance.

### Phase 4 — Card and Manufacturing Parity

**Outcome:** Existing cards, QR codes, NFC tags, and manufacturing flows continue working against the new Core data.

**Work:** Replace card resolution, assignment/reassignment, activation/deactivation, batch creation, assignment history, inventory filters, and ZIP/CSV manufacturing exports. Keep public profile rendering separate from card resolution. Make token and serial migration idempotent and preserve existing token destinations. Exercise actual D1 inventory, history, and search queries with a 10,000-card fixture; record query plans and measured latency before adding indexes. Bound export memory/CPU with stable pagination and incremental output, or document a measured runtime-safe bound while preserving complete deterministic CSV/ZIP output and retry behavior.

**Exit gate:** Scanned/tapped active cards resolve to the expected current slug; disabled/unassigned cards show correct states within the approved freshness bound; every existing token URL and direct-profile QR/NFC URL still resolves to its original destination; exports match stored tokens and pass the 10,000-card completeness/runtime checks.

### Phase 4.5 — Owner Service and In-Profile Catalog

**Outcome:** Owners and delegated staff can edit and publish only assigned business-page content through an independently authorized service, with optional catalog and WhatsApp cart, after isolated acceptance.

**Work:** Add isolated `owner.nextap.services` staging and production Access applications with email OTP and a separate owner Worker/audience. Admit only exact invited email identities. Invitations remain pending until email admission exists, expire after seven days, redeem atomically once for the verified email and scope, and replace pending tokens on resend. Canonical email matching lowercases the domain only and does not rewrite provider aliases. Store verified issuer/subject mappings. Check active D1 grants and the service flag on every request and immediately before activation. Reissue access to a verified replacement email through a NexTap operator, immediately revoke the old mapping, grants, and outstanding invitations, then require a fresh invitation. Suspected mailbox compromise requires verified mailbox recovery, invalidation of prior Access sessions, and proof of a fresh OTP before rebinding.

Adopt the approved capability vocabulary and server-side rules in the Phase 4.5 owner-service execution specification. Owner membership covers current and future business pages; delegated grants are explicit by business, page, and capability, bounded by the owner's own authority. `business:staff_manage` is owner-only and staff cannot invite staff. “All” and category checklist selections expand only to capabilities the owner may delegate on selected pages. Mutations require page read, uploads require the target module edit grant, and publishing requires current authority for each changed module plus page publish. Stable module IDs map to renderer section-kind allowlists. Assignments and entitlements come only from NexTap admin state. Catalog is separate from `has_menu`, which remains false for the reserved Menu destination. A `has_catalog` projection may support rendering but is never authorization authority. Preserve the current limits of 40 sections, 400 aggregate items, arrays of 100, and 512 KiB decoded text, with a 100-product catalog cap. Downgrade preserves drafts privately and blocks writes or publish that exceed or lose assignment, with impact preview and admin repair. Never discard content or partially publish. New assignments remain hidden until validated publication. Retain five publication versions under the existing policy and provide explicit urgent takedown.

NexTap staff manage the ready-to-use profile template and palette assigned to each page. The registered templates are `cafe`, `restaurant`, `salon`, `professional`, and `retail`; registered palettes are `olive-ink`, `terracotta`, `harbor`, and `berry`. Template recommendations pair cafe with olive-ink/terracotta/berry, restaurant with terracotta/olive-ink/harbor, salon with berry/olive-ink/terracotta, professional with harbor/olive-ink/berry, and retail with olive-ink/terracotta/harbor. Owners and delegated staff cannot change these assignments. Publication generation resolves the chosen template and palette into static output; public requests do not render them dynamically.

Each page has independent draft and publication state. Owners may change supported entries inside NexTap-created assigned sections and reorder those sections, but cannot create or delete pages or sections, change schemas, or enable unassigned modules. Reordering is page-scoped and must not require a whole-site build or unchanged-asset upload. Implement profile, catalog, and cart as three mobile-first views in one loaded page session. Fetch the content-addressed catalog payload on first entry and reuse it for later navigation in the session. Keep the cart in same-device storage, scoped by business, for seven days after its last change. Store product IDs, selected options, quantities, and EGP display-price snapshots only. Support up to 100 products with optional bilingual status stickers and product hiding. Price visibility is independently configurable per product and defaults visible; hidden prices do not appear in cart messages or snapshots. Before WhatsApp preparation, reconcile against the session's available catalog version and mark or remove unavailable or changed selections for correction. Show the prepared message and state that the business confirms final price and availability. NexTap Core does not create an order, payment, reservation, or completion state.

Store an effective branch-local IANA timezone per page. Use minute-resolution half-open `[start,end)` intervals, anchor overnight recurring hours to the start weekday, reject recurring overlaps, allow adjacency, and require explicit all-day state. Dated segments retain local time, chosen UTC offset, and UTC instant. Reject nonexistent daylight-saving times and require explicit choice for repeated times. One Open/Closed override per page takes precedence until expiry or cancellation. Offers for the same eligible products cannot overlap; announcements may coexist. Draft edits do not change public state before explicit publish. A minute UTC Cron reconciles due work idempotently, skips elapsed boundaries, coalesces only within a clock tick, prioritizes takedown and near-due work, alerts on overdue or repeated failure, and backpressures before accepting work that cannot meet its deadline. Ordinary scheduled transitions target visibility within five minutes; preserve three-minute deactivation/unpublish and one-minute emergency takedown maxima. Accepted scheduled transitions continue after actor revocation or service disable, but may activate only the approved current generation and must not resurrect expired state after rollback.

Keep public profile and catalog delivery static and CDN served with zero per-visit Worker, D1, or synchronous analytics access. New or reloaded sessions observe latest verified catalog hashes within the approved clock; existing tabs may retain bytes already downloaded. Retain approved aggregate analytics only: daily profile views and repeated WhatsApp, phone, and directions action counts, with prior-month comparison. Cloudflare Web Analytics is the selected profile-view source. Its site beacon token is configured in the client-side snippet; the separate GraphQL API token uses `Account Analytics: Read` scoped to the relevant analytics resources. Staging must prove that the selected RUM GraphQL dataset can filter or group by profile host/path and return daily counts at usable resolution before business-level daily view reports are claimed. Cloudflare documents `Host` and `Path` dimensions, but this dataset-level query capability remains unverified. Until validated, view values are unavailable; unsupported query capability returns for an explicit product decision. For actions, the static artifact sends `{path, action}` with only the current profile path and `whatsapp`, `phone`, or `directions` via same-origin `POST /api/analytics/action`, using `sendBeacon` and a keepalive fetch fallback. The Worker resolves the slug transiently to verify an active published page with the profile module assigned and to apply the per-page rate limit, then increments the business UTC daily aggregate. Main-page and branch actions merge. Reports have no page or branch breakdown. Repeated accepted signals each count; an optional per-page rate limiter may reject signals. This asynchronous, best-effort action signal is initiated only on an action and does not block navigation. No event rows, page IDs, slugs, request identifiers, visitor IDs, unique visitors, raw referrers, or per-visitor records are retained. The profile view path remains static and uses no Worker or D1 operation; only the configured Cloudflare beacon may report views. Do not add catalog events. Keep existing profile budgets of 15 KB compressed HTML, at most 15 requests through LCP, cold/warm p75 LCP of 5s/3s, p75 TTFB of 500ms, mobile cover of 35 KB, and core content without JavaScript. Approved 100-product bilingual catalog target budgets are a 25 KiB compressed index, 10 KiB shell delta and selected detail each, 12 KiB per visible thumbnail with at most four eager, six requests/100 KiB before first usable result, p75 first entry of 3s, and cached re-entry of 200ms. Validate these targets at 390x844 Slow 3G/4x CPU and on low-end Android with at least ten paired runs before Phase 4.5 acceptance. Cache-hit share is diagnostic only when its aggregate denominator is reliable, not a per-response gate.

`CLOUDFLARE_WEB_ANALYTICS_TOKEN` is an optional publication-time setting containing the Cloudflare Web Analytics site token. When unset or blank, generated HTML omits the beacon. When set, the shared renderer emits the beacon script with the token embedded as a public site identifier. Do not log the token. It is consumed while generating static publication/export HTML and does not add a per-visit Core Worker or D1 operation. Normal publication, scheduled publication, rollback rendering, and admin Pages exports use the same renderer setting so regenerated artifacts remain consistent.

Use stable opaque operation IDs across retries and per-attempt request IDs. Keep mutation audit atomic and redacted, preserve bounded denied/failed outcomes, and retain D1 audit for 90 days; diagnostic log retention is at most seven days. Never log personal data, secrets, draft/cart content, or visitor identifiers. Serialize promotion per shared Pages target, allow one active publish per page, bound parallel generation, and reject stale candidates. Reconcile partial failures while preserving verified output. Validate actual Pages upload quotas including aliases and details. Exercise a synthetic ten-page burst across at least three businesses with conflicts, revocation, retries, stale deployment, due work, aliases, and takedown. Preserve the $5/month Workers Paid assumption and $10/month recurring review threshold; an $8 projected alert remains optional and unapproved. Model account-specific Workers, Pages, D1, R2, storage, cache/purge, and identity costs before acceptance.

**Exit gate:** Isolated staging evidence passes for server-side authorization and revocation; independent page drafts and publications; private media and preview; verified page-scoped activation and in-target rollback; schedule latency and recovery; catalog/cart reconciliation and approved budgets; static request-path behavior; operations, burst, and account-specific cost; and support/recovery rehearsal. Phase 4.5 acceptance cannot waive or satisfy Phase 4, card reconciliation, legacy URL, or Phase 5 gates. The catalog and operational budgets in this phase are approved. No real owner service is enabled until this phase passes, the manual recovery procedure is rehearsed, and an explicit per-business enablement record exists. The service switch denies new owner/editor operations immediately but does not cancel an accepted public freshness or takedown deadline. NexTap retains an urgent publication takedown path.

### Phase 5 — Canary, Cutover, and Rollback

**Outcome:** Traffic moves gradually with existing URLs intact and a tested recovery path.

**Work:** Backfill and reconcile final data, publish a complete production artifact set, inventory and classify every printed destination as `/c/{token}` or `/b/{slug}`, verify token assignments and reserve direct-link slugs indefinitely, and attach `media.nextap.services` to the production R2 bucket. Before sending traffic, verify its DNS, TLS, exact media bytes/content types, cache behavior, and purge/update path with a synthetic derivative. Then route a canary group and compare page output, headers, documented static delivery evidence, performance, media, contact files, card redirects, errors, and publish freshness. The migration canary must use one portfolio already in production as its migration test candidate. Import and publish that portfolio through the approved migration path, verify its data and URLs end to end against controlled and verified source data, and proceed to broader migration only after the evidence passes. Keep a documented stop and restore path aligned with the existing rollback requirements. Phase 5 core canary/cutover may proceed with every owner-service switch off. Real owner activation requires Phase 4.5 acceptance, a rehearsed manual recovery procedure, and an explicit per-business enablement record. Retain the Vercel/Supabase compatibility origin as the rollback target for 30 days, subject to the Free-plan pause limitation; rehearse recovery timing rather than promising uninterrupted availability.

**Exit gate:** Production acceptance metrics pass for the one-production-portfolio migration test before broader migration and then for the canary and broader rollout; the portfolio's data, pages, media, cards, URLs, and required behavior pass end-to-end comparison against controlled, verified source data. Any mismatch or failed check stops expansion and invokes the documented stop/restore procedure. The `media.nextap.services` R2 hostname passes DNS, TLS, exact-byte/content-type, cache, and purge/update checks before traffic; every inventoried QR/NFC destination still reaches the same business page or token assignment; no unresolved data or URL mismatch remains; rollback via route/origin switch is rehearsed; monitoring and owner runbooks are in place.

### Phase 6 — Supabase Decommission

**Outcome:** Supabase is no longer a runtime or deployment dependency for NexTap Core.

**Work:** Disable legacy writes after the rollback window, reconcile final deltas, export/archive data under the approved retention policy, remove Supabase credentials and packages, retire migrations/RPC deployment steps, and verify all environments point to D1/R2/KV and the approved identity provider.

**Exit gate:** Source and deployment scans find no Core runtime Supabase calls or secrets; auth, media, cards, audit, backups, and exports are owned by the replacement; production smoke and restore tests pass.

## Migration Test Strategy

Migration tests are organized around product behavior and Cloudflare runtime boundaries. Default CI does not run Supabase/PostgreSQL implementation suites, Vercel-hosted journeys, or measurements of legacy routes. Those scripts remain available only for an explicit rollback investigation. Do not add new tests whose sole assertion is that a legacy provider, policy, RPC, deployment, or hosting behavior still works.

For each phase, test domain behavior deterministically, exercise Worker/D1/R2/KV boundaries with isolated target fixtures, and run end-to-end URL, authorization, cache, publication, and recovery checks against Cloudflare-local or staging resources when the phase requires them. Data migration integrity is checked with approved export manifests, counts/checksums, schema validation, and business fixtures; it does not require a standing test connection to the legacy platform. Keep the user-visible URL, security, and recovery requirements below as the acceptance contract.

## Rollout and Recovery

- Production URLs remain unchanged. Use route-level canary or equivalent Cloudflare routing only after static delivery is proven in staging.
- Keep the existing Vercel/Supabase system as the compatibility and rollback baseline until the Cloudflare replacement gates pass, then retain it as the migration rollback target for 30 days. Supabase Free may pause low-activity projects after seven days, so this is a recovery target, not a guarantee of always-on rollback. Rehearse reactivation and measure its recovery time before cutover; preserve a verified export and deployment artifacts for recovery if the project is paused.
- Before broader migration, complete an end-to-end migration test using one portfolio already in production as the candidate. Verify its controlled source data and migrated Cloudflare output, including page content, media, URLs, card destinations where applicable, and publication behavior. Stop expansion and use the documented stop/restore path if a comparison or acceptance check fails. This is a gated test plan, not authorization for destructive production changes.
- For rollback across the Vercel/Supabase-to-Cloudflare migration boundary, returning traffic to the existing Vercel/Supabase compatibility origin does not restore owner edits that exist only in D1. The initial owner-service release provides no automatic reverse-sync. Such edits may require manual re-entry, and replaced image bytes may require re-upload. Before real owner writes are enabled, retain D1 reference data, rehearse the documented manual recovery and re-upload path, and record product-owner acknowledgement. This limitation is not a recovery guarantee.
- Retain the five most recent immutable profile versions per business for immediate content rollback. Replaced image bytes are excluded from backup and rollback retention after no active publication references them.
- Publications are immutable. A failed publish keeps the previous version live; rollback selects a previous version and purges the stable URL. If that version refers to deleted media, the image is omitted and must be supplied again.
- D1 backups and export/import restore are verified before D1 becomes the only writable source. Compare the explicit backup table allowlist with the schema's complete application-table inventory and record the exact migration set/hashes. Verify artifact bytes and active media references; missing media in an inactive historical publication is allowed only when it was removed under the approved replacement policy. Replaced image bytes must be removed from source and retained backup generations once no active publication references them.
- No production DNS, data, or configuration changes occur during Phase 0 or Phase 1.
- Rollback triggers include elevated 404s, broken card routes, missing media, invalid publication output, authorization failure, data mismatch, or performance falling outside the agreed gate.

## Security, Privacy, and Reliability Requirements

- Separate admin and public route privileges, bindings, secrets, and deployment environments. Serve the admin application on `admin.nextap.services`; keep public profiles and Menu on their own host/path boundaries.
- Restrict admin access to NexTap staff through Cloudflare Access; separately enforce application-level authorization and cross-tenant access controls. Do not treat Access as a replacement for application authorization.
- Owner service uses isolated `owner.nextap.services` staging and production Access applications with email OTP and a separate Worker/audience. Admit only exact invited email identities and check verified issuer/subject mapping, active D1 grants, current revisions, module assignment, and the per-business service flag on every operation and before activation. Revoke old mappings, grants, and invitations immediately during recovery. Keep mutation audit atomic and redacted under the Phase 4.5 retention limits.
- Do not expose draft content, originals, credentials, card tokens, or admin exports through public buckets or cache keys.
- Validate uploads by bytes and resource limits; normalize and strip unsafe metadata from derivatives.
- Cache only public GET/HEAD output. Normalize slugs and reject untrusted host/query variations that could poison cache keys.
- Avoid logging contact data, auth tokens, full card tokens, or uploaded image content.
- Rate-limit card resolution, admin sign-in, uploads, and publishing. Public profile reads should not write to D1 or create per-visit logs; analytics may retain only aggregated counts without visitor identifiers or raw referrers.
- Monitor D1 busy errors, request failures, CDN cache status where exposed, stale publication versions, failed purge, storage growth, and restoration readiness. Unavailable per-response cache status is not a release blocker.

## Dependencies and Assumptions

- Cloudflare controls DNS/edge for `nextap.services`; Hostinger remains registrar. The actual current request path observed in this audit is Vercel, so Cloudflare route/cache behavior must be demonstrated on the production hostname before cutover.
- The separate Menu repository owns Menu pages and stable Core business ID/slug tenant identity. Core admin owns `has_menu`; the public profile link is `/b/{slug}/menu` and routing must deliver it to the separate Menu application without a Core-to-Menu runtime API dependency or provisioning callback.
- The admin application is planned for `admin.nextap.services`, protected by Cloudflare Access. `CLOUDFLARE_ACCESS_AUD` is deployment-generated and remains unset until the staging Access application is created for that hostname.
- NexTap currently uses the Supabase Free plan. Supabase documents that low-activity Free projects may be paused after seven days; the 30-day rollback window therefore requires a tested reactivation/recovery procedure and cannot mean guaranteed always-on legacy availability without a plan change.
- Current route and schema evidence is from the repository and prior staging handoffs. Authoritative production counts and a verified export are required before capacity or migration sizing.
- Current observed profile HTML is about 7.3 KB compressed, but image, request, and latency budgets—not HTML alone—determine mobile performance.
- Initial platform budget assumes the $5/month Workers Paid plan and a $10/month total recurring platform spend review threshold. The threshold is a review trigger, not a hard availability cap. Supabase and Vercel are currently on Free plans during migration; any paid identity or service cost counts toward the same threshold. Actual spend depends on traffic, cache-hit ratio, media storage/retention, and other usage, which remain unknown.

## Decision Status

The Menu path `/b/{slug}/menu` and indefinite, non-reassignable direct-profile aliases are owner-approved contracts. Cloudflare Web Analytics is the selected source for profile views, subject to staging proof of business-level daily query support, accuracy, availability, retention, and cost. Action counts use business/day/action D1 aggregates that merge main and branch activity. Per-profile view query support remains unverified. Revisit the platform cost threshold after a month of measured usage or before adding a paid service.

## Risks

| Risk | Impact | Mitigation |
| --- | --- | --- |
| Stable `/b/{slug}` cannot bypass Worker execution | Violates the explicit hot-path requirement | Prove routing in Phase 0; stop and return with concrete route options if it fails. |
| KV stale state serves a renamed, disabled, or deleted page | Stale public data or card routing | Keep D1 authoritative, bound TTL, purge, tombstone, and test the approved freshness SLA. |
| D1/R2/KV do not share a transaction | Partial publication or stale pointer | Stage immutable artifacts, verify manifests, switch pointer only after verification, reconcile, retain old version. |
| Auth replacement weakens existing access control | Admin data exposure or lost recovery path | Gate staff access with Cloudflare Access; test deny-by-default, MFA/recovery, logout, and application-level authorization. |
| Media migration preserves slow or uncached delivery | LCP remains poor after database migration | Optimize responsive derivatives, use direct R2/CDN, remove cookie variation, and verify delivery policy and measured performance with available telemetry; do not make an unobservable per-response cache HIT a release gate. |
| Required product behavior is missed in D1 port | Admin or manufacturing regressions | Map user outcomes and authorization contracts, reuse the story catalog, and run isolated D1/application behavior tests. |
| Menu path or deployment conflicts with Core routes | Menu link, assets, or auth break | Test shared hostname path routing and assets before route freeze. |
| Production traffic changes before rollback is proven | Downtime or broken QR/NFC links | Canary, preserve old origin, rehearse route rollback, keep URLs fixed. |
| Supabase Free pauses during the 30-day rollback window | Legacy rollback may need project reactivation before serving traffic | Rehearse reactivation and recovery timing; retain verified logical exports and deployment artifacts; do not claim always-on rollback on Free. |

## Definition of Done

- All phases pass their exit gates and owner decisions are resolved.
- Existing profile, slug alias, token-based and direct-profile QR/NFC URLs, contact VCF, public media, admin, and manufacturing contracts pass staging and production smoke tests.
- A warm `/b/{slug}` response is served statically without Worker execution or database access.
- Proposed performance gates pass on repeated cold/warm lab runs and representative real devices; field data is monitored after release.
- D1 authorization, backup/restore, rollback, and publication reconciliation are tested.
- The Menu application remains independent and is reachable through the agreed link contract.
- Supabase credentials, runtime dependencies, and deployment steps are removed only after the rollback window and final reconciliation are complete.

## Source Documents

- EGM concepts brief (`concepts_brief.md`)
- [Architecture audit and measured baseline](../research/LANDING_PAGE_CLOUDFLARE_MIGRATION_AUDIT.md)
- [NexTap product contract](../product/PRODUCT.md)
- [NexTap user and admin stories](USER_ADMIN_STORIES.md)
- [Supabase production readiness and Free-plan pause behavior](https://supabase.com/docs/guides/platform/going-into-prod)

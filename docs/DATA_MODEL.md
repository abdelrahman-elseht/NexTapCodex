---
Status: current local D1 model, target invariants, and historical parity reference
Owner: NexTap Core engineering
Supersedes: none
Path globs: workers/phase1-foundation/src/**, infra/cloudflare/d1/**
Topic tags: database, migration, publication, authorization, cards, media, routing
---

# NexTap Core Data Model

This document separates the implemented local D1 schema and worker behavior from target invariants and historical Supabase/remote evidence. It describes local source files, not hosted deployment state. The checked-in migration chain is [infra/cloudflare/d1/migrations](../infra/cloudflare/d1/migrations/INDEX.md), `0001_local_phase1_foundation.sql` through `0010_invitation_delivery_outbox.sql`; matching local worker code is under [workers/phase1-foundation/src](../workers/phase1-foundation/src/INDEX.md). No statement here proves that a remote database, bucket, domain, or migration is deployed. Current product sequencing is Phase 1 (local domain/API/runtime), Phase 2 (local interfaces and acceptance), Phase 3 (staging acceptance and isolated production deployment); Phase 4.5 is only a historical label for owner-service contract work and behavior.

## Authority and current stage

| Concern | Current source of truth | Target direction |
| --- | --- | --- |
| Domain terms | [CODEBOOK](../CODEBOOK.md) | Preserve business ID, page, slug, alias, draft, publication, and card-token meanings. |
| Local implementation | [D1 migration chain](../infra/cloudflare/d1/migrations/INDEX.md), [worker source](../workers/phase1-foundation/src/INDEX.md), [schema decisions](../infra/cloudflare/d1/SCHEMA_DECISIONS.md) | These files define the checked-in local schema and implementation; they say nothing by themselves about remote application state. |
| Target runtime ownership | [Target architecture map](ARCHITECTURE.md) | D1 owns mutable Core records; R2 stores verified immutable publication/media artifacts; KV is a non-authoritative cache. |
| Product and migration requirements | [Landing delivery PRD](specs/NEXTAP_LANDING_DELIVERY_AND_SUPABASE_EXIT_PRD.md) | D1 owns mutable Core records; R2 owns immutable publication output and public media; KV is a non-authoritative lookup cache. |
| Historical compatibility evidence | [Phase 1 parity inventory](research/PHASE_1_LEGACY_PARITY_INVENTORY.md) and cited historical migrations/tests | Treat as evidence for compatibility only. Historical source paths may not exist in this checkout. |

The implementation status in the current checkout is local source status. Any historical Supabase or Cloudflare staging evidence is date-bound; fresh evidence is required before asserting current remote resources or migration application.

## Implemented local D1 schema

The authoritative physical schema is the ordered local D1 chain. Migration filenames are `0001_local_phase1_foundation.sql` through `0010_invitation_delivery_outbox.sql`, followed by `0011_business_brand_and_branch_timezone.sql`, `0012_profile_palettes_and_business_type_presets.sql`, `0013_catalog_product_descriptions.sql`, `0014_staff_lifecycle.sql`, `0015_pager_push_subscriptions.sql`, `0016_catalog_product_details.sql`, `0017_media_asset_renditions.sql`, `0018_media_companion_renditions.sql`, `0019_pager_tables.sql`, `0020_static_page_sync.sql`, `0021_schedule_work_claimed_at.sql`, `0022_loyalty_counter.sql`, `0023_pager_order_guard.sql`, and `0024_loyalty_guest_cards.sql`. Read the SQL for exact columns, checks, indexes, and foreign keys; this inventory is intentionally grouped by responsibility.

| Responsibility | Local tables and key relationships |
| --- | --- |
| Business/page identity and drafts | `businesses`, `business_pages`, `page_sections`, `page_contacts`; pages belong to businesses and can reference parent pages. `slug_registry` owns canonical slugs and aliases. `slug_change_requests` records requested URL changes; `staff_slug_capabilities` records staff URL-change capability. |
| Plan entitlements | `businesses.plan_tier` and `businesses.revision` hold the staff-assigned tier and its concurrency fence. Tier changes and their audit event are committed together; image/catalog constraints apply on future writes without deleting existing records. |
| Publication | `publication_candidates`, `page_publications`, `page_publication_pointer_guard`, `publication_media`; publications bind immutable page output and verified manifest metadata to D1 references. `catalog_publications` stores catalog artifact revisions and `catalog_reference_reconciliation` supports repairing catalog references. `static_page_sync` lists pages whose static-host copies (`b/<slug>` in R2) still need refreshing after a publish, rollback, availability, archive or slug change. |
| Media | `media_assets`, `media_asset_renditions`, `page_media_references`; D1 metadata is separate from object bytes. |
| Inventory and staff | `card_batches`, `cards`, `card_assignment_history`, `staff_identities`, `staff_business_grants`; `takedown_events` records takedown actions. |
| Schedules and catalogs | `page_schedule_jobs`, `page_schedules`, `page_schedule_work`, `page_catalogs`, `catalog_categories`, `catalog_products` (including optional bilingual `description_json`, migration 0013: default `'{}'`, 32 KiB SQL cap; owner writes limit each language to 2,000 characters; `details_json`, migration 0016: default `'{}'`, 16 KiB cap), `catalog_product_categories`, `catalog_custom_fields`, `catalog_option_groups`, `branch_catalog_links`. |
| Tracking, leads, and entitlements | `page_tracking_settings`, `page_feature_assignments`, `business_feature_entitlements`, `wifi_forms`, `wifi_leads`, `image_plan_limits`; `profile_analytics_daily` is a legacy local business/day aggregate and is not branch-attributed analytics. |
| Pager device configuration | `pager_push_subscriptions`; each row is the Web Push device configuration of an operating page (a branch, or the main page while the business has no live branches; see `domain/operating-pages.ts`), unique by page and endpoint. Optional `label` (the owner's name for the phone) and `tables` (its waiter section as ranges such as `1-5,8`; NULL means every table). `page_pager_settings` holds an operating page's optional `table_count` (1 to 500). Rules: `domain/pager-tables.ts`. `pager_order_guard` holds one row per guest order attempt for the order limits (table, a SHA-256 phone key, state `waiting`/`done`/`ignored`/`blocked`, time; no order content), pruned after 2 days. Rules: `domain/pager-order-guard.ts`. |
| Loyalty stamps and cashier mode | `loyalty_programs` (per business: on/off, stamps per free item, free item wording, minutes between stamps, a cashier's daily stamp cap), `loyalty_cards` (per business and keyed hash of the guest's phone; last 3 digits, optional first name, stamps, free items given), `loyalty_events` (each stamp and free item with the cashier's name and the branch-local day; undone stamps keep `undone_at`; deleted after 90 days), `counter_cashiers` (name, role cashier or manager, salted PIN hash, wrong tries) and `counter_locks` (a phone in cashier mode, keyed by the hash of its cookie, with the signed-in cashier). `loyalty_order_claims` (a guest order with a phone number, for a one-tap stamp; 2 days) and `loyalty_card_links` (hashes of the private card tokens guests' phones keep). Rules: `domain/loyalty.ts`, `domain/loyalty-guest.ts`, `domain/counter.ts`, `domain/loyalty-keys.ts`. |
| Owner access and invitation delivery | `owner_identities`, `owner_invitations`, `owner_memberships`, `owner_business_grant_state`, `owner_service_settings`, `owner_page_assignment_state`, `owner_page_module_assignments`, `owner_page_grants`, `invitation_delivery_outbox`. |
| Audit, idempotency, and operational limits | `audit_events`, `operation_receipts`, `operation_rate_limits`, `business_daily_actions`. |

The migration history is local source provenance, not proof of remote application. Owner identity, grant state, owner-service settings, page assignment state, and module assignment are distinct concepts: `owner_business_grant_state` is a business-scoped revision fence for membership/grant changes; `owner_service_settings` is the enablement setting. They must not be treated as one table or one business rule.

The local worker implements the application-owned behavior, including authorization, idempotency, draft revision checks, publication rendering/verification/activation and rollback, schedules, catalog artifact activation, tracking settings, Wi-Fi lead lifecycle, and invitation delivery. See [domain modules](../workers/phase1-foundation/src/domain/INDEX.md), [routes](../workers/phase1-foundation/src/routes/INDEX.md), and [security](../workers/phase1-foundation/src/security/INDEX.md). SQL has no triggers or stored procedures; workflow invariants remain enforced by application services and migration constraints.

## Historical Supabase and remote parity evidence

The prior Supabase implementation is a compatibility reference, not the current schema source. The cited legacy paths in [Phase 1 parity inventory](research/PHASE_1_LEGACY_PARITY_INVENTORY.md) document UUID identity, slug-alias retention, immutable publication semantics, card identity/history, and media privacy. Some cited `supabase/migrations` and `supabase/tests` paths are historical references and are not present in this checkout. Do not treat those paths as current files, restore them, or infer live Supabase resources from their mention. Likewise, a checked-in migration or worker binding does not establish a hosted D1/R2/KV deployment.

| Concept | Historical representation | Relationship and role |
| --- | --- | --- |
| Staff identity/admission | Supabase Auth user plus `public.owner_users`; later `private.admin_admissions` and an `admin_role` capability | Internal NexTap staff only. It is not business-owner self-service identity. Authorization is implemented through current application checks and database policies. |
| Business | `public.businesses` | Stable UUID identity, shared profile metadata/provider profiles, and active/archive lifecycle. A business can have a main page and branch pages. |
| Page | `public.business_pages` | Belongs to a business; has a canonical public slug, page type/template, optional parent/branch data, active state, draft revision, and current published-version pointer. |
| Draft sections | `public.page_sections` | Ordered, enabled section records attached to a page; typed by section kind with structured JSON content. Current content size and shape constraints are in migrations. |
| Publication | `public.page_publications` | Immutable snapshot associated with a page and monotonically increasing version. A page points to its active snapshot. The snapshot contains publication-ready business/page/section data. |
| Slug history | `public.page_slug_aliases` | Previous slugs resolve to their original page after a rename. The slug is a route address, not an identity. |
| Card batch and card | `public.card_batches`, `public.cards` | A batch groups manufactured card inventory. A card has a stable token and serial, lifecycle state, and optional current page assignment. |
| Card transition history | `public.card_assignment_history` | Records assignment/status transitions, actor, reason, and time; card identity is retained. |
| Media metadata | `public.media_assets`, private publication-media references | Historical model: tracks business media metadata and publication references; bytes were held in Supabase Storage. |
| Audit and idempotency | `public.audit_logs` and private operation receipts/request records | Records administrative actions and makes sensitive inventory operations retryable without duplicate effects. Exact private support tables are migration-defined. |

These are historical compatibility behaviors, not current local table names or source paths. Use the migration inventory above for the checked-in schema and the parity inventory for historical behavior evidence.

## Target identity and relationships

The target model retains stable IDs across the migration. Public identifiers must never become primary identity merely because they appear in URLs.

| Target concept | Identity and relationship | Integrity responsibility |
| --- | --- | --- |
| Business | Stable opaque Core business ID; parent for one main page and zero or more branch pages | Enforce valid business lifecycle and one main page. Admin-only application services authorize access. |
| Page | Stable opaque page ID; belongs to one business and may belong to a parent page for branch grouping. `template_id` is persisted per page; the current code registry supports only `profile-default`. Migration 0012 adds page-scoped `business_type_preset_id`, default `general`. | Enforce business relationship, page type, branch uniqueness where required, and valid active-publication reference. Layout rendering and business-type preset definitions remain code-owned; preset assignment increments the draft revision and is audited. |
| Business brand settings | Canonical one-to-one presentation settings shared by all pages of one business, stored in `business_brand_settings` rather than page profile JSON. | Migration 0012 references table-backed `profile_palettes`; the `default` colors match CSS `--wine` / `--gold`. Staff manages palette records; owners on T3/T4 may select active palettes. Archiving keeps assignments resolvable. Nullable logo/cover asset references and revision checks remain domain-enforced. |
| Business-type preset | Versioned code registry entry assigned per page; provides bilingual catalog/item/cart wording, section availability, fulfilment modes, and suggested catalog fields. | Registry IDs are `general`, `restaurant`, `clothing`, `pharmacy`, and `salon`; unknown persisted IDs read as `general`. A new branch with no preset of its own takes its main page's preset, so a restaurant's branches keep on-site ordering. Field suggestions never replace or mutate business-defined catalog fields. Preview and publication share one resolver, and publication snapshots the result. |
| Profile palette | Staff-managed bilingual named pair of primary and secondary `#RRGGBB` colors in `profile_palettes`; 0012 seeds default, olive-ink, terracotta, harbor, and berry. | Revision-fenced CRUD and assignment are audited. Archived palettes remain usable by existing assignments but are omitted from owner choices. Unknown/null assignment reads resolve to `default`. |
| Branch timezone | Durable IANA timezone owned by a branch page (`business_pages` where `page_kind='branch'`). | Migration 0011 adds `business_pages.timezone TEXT NOT NULL DEFAULT 'Africa/Cairo'`, backfilling existing pages through the column default. Domain writes validate supported IANA zones. Schedules retain their timezone snapshots and absolute UTC instants when the branch timezone changes. |
| Staff lifecycle | Migration 0014 adds `businesses.archived_at`; `business_pages.revision` (default 1, > 0), `archived_at`, `archived_availability_state` (`available`/`unavailable`), and `business_archive_availability_state` (`available`/`unavailable`). Archived businesses are stored as `status='inactive'` with non-null `archived_at`; staff reads expose effective status `archived`, and restore sets `status='active'`. No hard deletes: archive is reversible and staff-only, requires a reason and revision fence, and writes its audit event atomically. Business archive saves each page's availability into `business_archive_availability_state` and sets it to `unavailable`; page restore returns the saved state. Page archive saves into `archived_availability_state` (the business-archive saved value when present, else current availability) and sets `unavailable`. Owner discovery and public delivery require an active business, and no slug, alias, publication, or membership is released. Export excludes pages with `archived_at` set or a non-active business. |
| Card replacement | One D1 batch revision-fences the assigned active card and disables it with history reason `replaced`, activates an inactive, unassigned card from the same business and assigns it to the same page, records both histories, and audits the action. Cards are disabled or replaced, never deleted. |
| Canonical slug | Globally unique route name for a page | Application validates normalized slug syntax and reserves it atomically. Database unique constraints prevent collisions. |
| Slug alias | Historical slug mapped to the same stable page ID | Aliases cannot point to a different page after creation and cannot be reclaimed by a new page. A rename reserves the old canonical slug as an alias in the same logical operation. |
| Draft | Mutable admin editing state for a page, including ordered sections and associated business-level values | Only application-level admin authorization can read/write it. Draft data must never be published from public storage or public cache paths. |
| Publication | Private candidate and immutable publication metadata keyed by publication ID, page, and version; generated HTML and manifest are external artifacts. Template rendering is code-owned; business brand settings are shared D1 state. | Version uniqueness and artifact verification/activation are enforced by schema constraints plus application workflow. The manifest records byte length and SHA-256 with referenced media artifacts. Public profile delivery serves generated output and does not render the template at request time. A D1 candidate alone is not public output. |
| Card batch | Stable batch ID plus required unique `batch_code`; new target-created batches use the `BATCH-*` convention | Preserve imported legacy batch codes exactly. Target-only rows that predate the code receive `BATCH-MIGRATED-<id>`. Batch codes are manufacturing identifiers and must remain available to admin and export workflows. |
| Card | Stable card ID plus permanent opaque token and manufacturing serial; optional assigned page and batch | Token and serial uniqueness, valid status, and assignment references are constrained. Authorization, eligible-page rules, transitions, and idempotency live in application services. |
| Assignment history | Append-only record relating a card to old/new page and status, actor, reason, and time | Preserve auditability; do not rewrite prior transitions to represent current state. |
| Media asset | Stable media record and content hash; owned by a business and referenced by draft/publication data. `media_asset_renditions` links a slot photo to its companion file, by role (`item-window` for a product photo, `logo-view` for a logo). | Validate ownership, object key, format (AVIF or WebP), the per-slot byte cap (`media-slots.ts`; a photo that cannot reach SSIM 0.95 within its slot's cap may use the 25,600 B rescue size, `photoSlotRescueCap`, and no file is ever above 25,600 B), the slot's exact dimensions, and publication reference before public delivery. The owner's browser crops and encodes one file per slot, plus the companion file for a product photo or a logo; other slots have no rendition link. The Worker validates and stores them. |
| Admin identity/capability | External identity-provider subject mapped to allowed Core capabilities | Cloudflare Access controls entry to the admin host; application services still authorize every operation. Do not infer an admin role from user-editable profile metadata. |
| Audit event | Actor, operation, entity reference, bounded metadata, and timestamp | Append-only by application convention and constrained references where appropriate. Never store secrets, full card tokens, or uploaded content in audit details. |

The local implementation separates staff identity/capabilities from owner identity/membership. Owner operations are scoped by active membership, service enablement, page module assignment, and page-scoped grants. No Menu-owned entity, Core order, payment, or inventory reservation state is introduced.

## Owner-service behavior (historical Phase 4.5 contract)

The Phase 4.5 label comes from an earlier work breakdown; it does not change the current Phase 1-2-3 sequence. Local D1 migration `0008_owner_identity_and_grants.sql` and `0010_invitation_delivery_outbox.sql` implement owner identity, invitations, membership, grant revision state, service enablement, page module assignment, page grants, and invitation delivery outbox. Identity issuer/subject uniqueness, invitation token hashing and single redemption are schema/application contracts. Staff admission remains separate in `staff_identities` and staff grants.

NexTap-owned state remains authoritative. `owner_service_settings` stores the per-business switch, default off; grant revision is stored in `owner_business_grant_state`. Staff authority is represented by page-scoped capabilities. Page module assignments are distinct from grants and have per-module and page-wide revisions. Assignment or entitlement downgrade preserves private content and blocks affected edits/publication until an administrator resolves the impact. A catalog is available only with explicit page assignment; it does not use or alter `has_menu`.

Owner profile edits use the current page draft/revision path; this schema does not define an `owner_page_drafts` table. `page_schedule_jobs` and `page_schedules` hold schedule state/work. `page_catalogs` and related category/product tables store page-scoped catalog state; custom fields, option groups, and branch links are separate records. The 100-product maximum is service-enforced because D1 has no triggers or cross-row count constraint. A missing `owner_service_settings` row denies owner operations; missing page module assignment rows mean no module is assigned.

Owner draft documents (no schema change, validated in `domain/profile-validation.ts` and `domain/profile-visitor-settings.ts`, 2026-12-11) may also carry: per branch card, `tapTo` (`maps` or `link`) and `linkHref` (a full `https://` address up to 2,048 characters, required when `tapTo` is `link`; otherwise 422 `invalid_profile_branch_link`); the page `currency` (EGP, SAR, AED, QAR, USD, EUR or GBP, default EGP; prices stay in hundredths); and `visitorMessages`, the owner's wording for parts of the messages the page sends (book now, order heading and type lines, totals, table and pickup notes), each at most 300 characters. Unset values use the page-language defaults, so older drafts stay valid.

Publication remains on the `publication_candidates`, `page_publications`, `catalog_publications`, and `business_pages.published_publication_id` path. Catalog publication records verified artifact metadata for a catalog revision; they do not create a separate page publication. Activation checks current revisions and artifact verification. A candidate or D1 snapshot alone is not public output.

Owner mutations use idempotency receipts and redacted audit writes. Exact fingerprint/replay behavior is operation-specific. The active Phase 2 contract retains audit events for 90 days and diagnostics for at most seven days; the local schema does not itself expire audit rows. Authorization, email normalization, capability ceilings, revision increments, schedule overlap/DST rules, product caps, immutable artifact transitions, and retention cleanup are service responsibilities. The Phase 4.5 owner-service spec remains a historical behavior reference; see [D1 schema decisions](../infra/cloudflare/d1/SCHEMA_DECISIONS.md).

## Publication and storage boundary

The local implementation separates mutable D1 state from the public read model:

1. Application services validate an authorized draft and its media references.
2. The publisher creates a private candidate and generates canonical public HTML from the validated snapshot. The local Phase 1 worker renders and writes HTML, manifest (including byte length and SHA-256), and referenced media to R2 using versioned keys. JSON in R2 is not the canonical public delivery artifact. Phase 3 remains the staging/platform acceptance and isolated production deployment milestone; it is not a claim that local publication has been deferred.
3. The publisher verifies object existence, hashes, and all referenced public derivatives before changing the active publication metadata/pointer.
4. It updates stable URL artifacts and cache/purge metadata as required by the route design proven in the migration PRD. A failed step leaves the prior publication usable.
5. Rollback selects a retained immutable version and restores the stable public route to it; it does not reconstruct a version from a mutable draft.

D1 and R2 do not share a transaction. Therefore D1 must never point at an unverified object set. Publication state should distinguish staging/incomplete work from active verified output, and reconciliation must detect orphaned versions or stale pointers. Do not expose drafts, private originals, upload credentials, or unpublished snapshots through public buckets or cache keys.

The public profile hot path is a static/CDN delivery requirement in the [migration PRD](specs/NEXTAP_LANDING_DELIVERY_AND_SUPABASE_EXIT_PRD.md). D1 is not queried per profile visit. KV is only a non-authoritative fallback lookup cache and must not decide canonical slug ownership, card status, revocation, or access authorization. R2 holds immutable generated HTML and content-hashed media; stable public URLs have explicit freshness and invalidation behavior. Exact object-key and routing mechanics remain open separately from the approved artifact type.

Profile views use the Cloudflare Web Analytics beacon, subject to proof that the selected account's GraphQL dataset can provide daily profile-path totals. Optional `CLOUDFLARE_WEB_ANALYTICS_TOKEN` is consumed during static HTML generation. When unset or blank, the renderer omits the beacon. When set, the renderer embeds the token as a public site identifier in the generated HTML; do not log it. Normal publication, scheduled publication, rollback rendering, and admin Pages exports use the same renderer setting. The beacon does not trigger a Core Worker or D1 operation on the public profile route.

The local schema includes page-level tracking selections and legacy `profile_analytics_daily` business/day action aggregates; these aggregates do not provide branch attribution. Tracking selections use stable action IDs (`phone`, `whatsapp`, `vcard`, `directions`, `branch:<index-or-id>`, `social:<platform>`, `pay:<method>`, `reviews`, `catalog`, `wifi`) derived from draft content, plus visible catalog product IDs, under a combined T1/T2/T3/T4 cap of 3/10/25/80. The approved product direction uses GA4 for branch/page reports and Cloudflare Web Analytics for views. Provider reporting, quotas, privacy/consent, delivery, and cost remain Phase 3 gates. Do not combine legacy aggregates with branch-attributed provider results or infer provider setup from local schema.

The owner editor saves the network name and optional password (`PUT /owner/businesses/:businessId/pages/:pageId/wifi-network`) with `qrSvg`: the Wi-Fi QR as an SVG string that the owner's browser generates from the same payload (`apps/owner/screens/live-editor/editors/wifi-qr-svg.ts`, `qrcode-generator` matrix at error level H, gold dots and square finder eyes, a centre N logo on a one-module white pad (at most 9% of the symbol area, never over function patterns; level H), white four-module quiet zone; the logo is kept only on versions 1 to 13 and dropped when it would need version 14 or higher (the code then uses the smallest version that holds the payload); about 1.6 to 2.9 KB gzip). The `profile-view` section stores it in `page_sections.content_json` at `wifi` (`ssid`, `password`, `qrSvg`). The server accepts `qrSvg` only as an SVG of shapes and gradients at most 32,000 characters (`invalid_wifi_qr`, 422; scripts, links and event handlers are refused). Publication writes the SVG as its own versioned artifact, `publications/:businessId/:pageId/v:n/wifi-qr/:sha256.svg` (`image/svg+xml`, listed in the manifest), and the published page data carries only `qrSvgPath`; the SVG body never enters the page HTML. The customer page fetches that file after the page has loaded (idle time), and the Wi-Fi window shows it with no animation. A save with no code (the network changed, or generation failed) removes the stored code, so a code never outlives its network. Pages without a stored code: the customer page draws the QR from the name and password, loading the QR script only when the Wi-Fi window shows it. A PNG `qrImage` field from an earlier draft is ignored and removed on the next network save.

Order charges are stored in the same `profile-view` content at `orderCharges` (`onsite`, `delivery`, `pickup`; integer minor units for flat amounts, percent values otherwise). On-site service is either `servicePercent` or `serviceFeeMinor`, never both; delivery uses `deliveryFeeMinor`. Service, percent or flat, is taxed with the subtotal (VAT applies to the service charge in Egypt); the delivery fee is untaxed. Validation is in [domain/order-charges.ts](../workers/phase1-foundation/src/domain/order-charges.ts). No D1 migration is needed because the value lives in JSON content.

Wi-Fi leads use separate page/form-scoped `wifi_forms` and `wifi_leads` records with `business_feature_entitlements` independent of plan or page assignment. The public submit path is `POST /api/wifi-forms/:formId/leads` and takes two D1 round trips. New businesses start with owner service and the independent Wi-Fi entitlement enabled; staff can later revoke that entitlement. Local service behavior enforces up to seven-day retention, idempotent submission, hourly expiry, and permission-checked search/export/delete. Skip and non-submission interactions create no Worker request. Lead values and Wi-Fi passwords are excluded from logs and analytics. Scheduled publication and catalog reconciliation run on a five-minute cron and may be up to five minutes late plus execution time; the indexed due probe exits before repair or claim work when nothing is due.

Pager request payloads and guest order details are ephemeral: they are sent to push services and are never persisted by NexTap. For the order limits (owner-approved 2026-12-12), `pager_order_guard` keeps only the table, a hashed phone key (from the order route's HttpOnly `nx_pager` cookie, or the IP), the order's state and its time, for 2 days. `pager_push_subscriptions` stores device configuration (endpoint, `p256dh`, and `auth`) scoped to a branch page, not pager requests. Subscriptions remain until the owner disconnects the device or its push service returns 404/410; they have no time-based expiry. VAPID credentials are Worker secrets and are never stored in D1.

Profile drafts are partial and save without publication completeness checks. Publication requires a business name and at least one phone or WhatsApp contact method; validation returns missing profile section IDs. Catalog product titles, category names, and descriptions require the page's primary language, with other translations optional and resolved at render time.

Catalog option values may be a plain label, a bilingual label, or an object with `label`, `priceMinorDelta`, `soldOut` and, since 2026-12-11, `productId` (1–100 characters). A `productId` links the choice to another product in the same catalog, so an add-on or a combo pick shows that product's name, photo and price on the page. Cart lines allow a quantity of 1–99.

Catalog offer and schedule presentation values (badge kind, owner-entered original price `priceMinorBefore`, sticker text `stickerText` with English and Arabic, optional card image asset ID `imageAssetId`, and optional sticker image asset ID `stickerAssetId`) are serialized in the existing JSON snapshots. A bundle offer also carries its item-window `details` (tags and facts, the product details shape) and its own `options` (option groups in the product option shape), validated in the page language when saved (`schedule-offers.ts`); both are optional and stored in the same JSON. Sticker text defaults come from `workers/phase1-foundation/src/domain/offer-stickers.ts` and are resolved when the offer is published. Percentage-off and savings copy are derived by the site renderer; no D1 columns are needed.

## Slug, card, and menu invariants

- `/b/{slug}` is a public route; the slug is not a tenant/business ID.
- A slug rename preserves prior addresses as aliases to the same page. The slug namespace includes current slugs and retained aliases, so an old address can never be assigned to another business.
- Printed direct-profile QR/NFC destinations already contain `/b/{slug}` and have no card-token lookup. The owner-approved Phase 1 decision requires every historical slug to remain an alias to the same page indefinitely and never be reassigned. This decision supersedes the conflicting PRD retention clause; see the [Phase 1 execution spec](specs/NEXTAP_PHASE_1_EXECUTION_SPEC.md).
- `/c/{token}` uses a stable card token. An active card resolves to its currently eligible published page; unassigned, disabled, replaced, inactive, and invalid cards retain distinct public unavailable behavior where required.
- Card state is canonical mutable state. KV may accelerate a fallback lookup only within a bounded freshness policy; it is not the revocation authority.
- A publication includes Core-controlled `has_menu`. The owner-approved profile link when true is `/b/{slug}/menu`; when false, no Menu action appears. This decision supersedes the conflicting PRD URL clause. Core stores no Menu data and performs no Menu API/database/Worker request to render a profile. Phase 1 records the contract; it does not implement the Menu page or static publication.
- Contact VCF output is derived only from published contact fields and is not an independent source of profile truth.

## D1 target boundaries

D1 is proposed for mutable Core records, not public page rendering. Logical record groups are:

| Group | Logical responsibilities | Keep out of the database layer |
| --- | --- | --- |
| Business and page | Stable IDs, lifecycle, page/branch relationship, canonical slug, draft revision, active publication reference | Template rendering and field-level business decisions. |
| Draft content | Ordered section rows or a validated versioned document, provider/contact configuration, FAQ, service cards, gallery, manual testimonials, and media references | User-facing validation copy, publication HTML generation, menu calls. |
| Publication candidate | Private snapshot tied to current page/business state; locally generated through the publication workflow | Candidate validation, rendering, artifact/media verification, activation, and rollback are implemented locally; Phase 3 adds staging acceptance and isolated deployment evidence. |
| Slug ownership | Canonical slug and immutable historical aliases | Cache freshness or edge routing implementation. |
| Publication registry | Publication ID/version, immutable artifact keys, manifest/hash, publish actor/time, verified/active state | HTML serialization, image transforms, non-transactional object orchestration. |
| Card inventory | Batches, cards, token/serial, status, assignment, revision/idempotency identifiers | Permission policy, eligibility workflow, QR drawing/export formatting. |
| Audit and operation records | Administrative audit entries and bounded idempotency receipts needed for safe retries | Request-specific control flow or large payloads. |
| Admin identity mapping (if needed) | Stable external subject identifier and minimal capability/allowlist mapping | Authentication/session issuance; Cloudflare Access remains the edge identity gate. |

Use database constraints for relational integrity, uniqueness, allowed states where stable, and referential safety. Keep authorization decisions, publication sequencing, card transition rules, slug rename workflows, media processing, and cross-service coordination in typed application services. Do not add SQL stored procedures, triggers, Redis, Durable Objects, or a second database unless an observed requirement proves they are necessary and the architecture contract is revised.

For transaction design, group only the D1-owned changes that must be atomic (for example a canonical-slug rename plus alias reservation, or a card state plus its history/audit record). Keep R2 upload, image processing, cache purge, and other external effects outside D1 transactions. Use idempotency keys and reconciliation for operations spanning D1 and R2. The exact D1 transaction API and batch size limits must be verified against current Cloudflare documentation during schema implementation.

## Media model and lifecycle

Historical Supabase Storage and `public.media_assets` are compatibility references. The local implementation uses R2 for versioned publication output and public media artifacts; private originals remain outside public access. Each public derivative is content-addressed and immutable. Replaced media cleanup follows reference checks and local lifecycle behavior. The production `media.nextap.services` hostname, DNS, TLS, cache, and purge state require fresh Phase 3/5 platform evidence and are not asserted here.

Historical AVIF upload behavior is recorded in the legacy parity inventory. The browser upload path prefers AVIF and can fall back to still WebP when AVIF encoding is unavailable. The worker accepts only validated `image/avif` and still `image/webp` payloads; WebP RIFF/chunk framing and dimensions must match the declared MIME, and animation is rejected. Private object suffixes and D1 `content_type` come from validated bytes, not filenames. Private objects use `private, no-store`; public derivatives retain hash-addressed immutable URLs and MIME metadata. Do not infer format support from a filename extension.

## Migration and reconciliation rules

1. For local implementation, inspect every checked-in D1 migration and worker contract test. For historical parity, consult the parity inventory and its cited evidence; do not assume historical Supabase paths exist here.
2. Define target IDs and deterministic mappings before copying data. Preserve business/page IDs, canonical slugs, all aliases, publication IDs/versions, card tokens/serials, assignment history, audit references, and media ownership where compatible.
3. Make imports repeatable and idempotent. Re-running an import must not duplicate a business, publication, card, history record, or object.
4. Compare source and target counts plus per-record hashes/behavior for all active pages, publications, aliases, cards, assignments, media references, and required admin state. Explain every mismatch.
5. Test authorization and negative access cases independently; successful migration counts do not prove tenant/admin isolation.
6. Reconcile final deltas before cutover. Preserve the old source and verified exports for the rollback window; do not disable Supabase until the PRD's final exit criteria pass.

## Open design decisions

These recommendations are grounded in the Phase 2 staff screen contract but are not approved schema changes. Resolve ownership and exact field constraints in the authoritative product/schema contract before implementation.

| Decision | Why it remains open | Required evidence/owner |
| --- | --- | --- |
| Hosted identity and platform configuration | Local identity and authorization code does not prove hosted Access, provider, secret, or account setup. | Current environment configuration and staging acceptance evidence. |
| Hosted publication delivery/freshness | Local D1/R2 code cannot prove DNS, Pages/R2 hostnames, CDN behavior, purge, or stale deadlines. | Phase 3 isolated staging observations and applicable production pre-traffic gates. |
| Provider analytics reporting | Local selection state does not prove account data availability, quota, privacy, or reporting. | Phase 3 account-specific staging evidence. |
| Hosted recovery objectives | Local backup routines/tests do not prove hosted backup cadence or restore objectives. | Representative hosted restore rehearsal and recorded evidence. |
| Canonical presentation | Palette colors are business-wide; business-type presets and layouts are page-scoped. Migration 0012 stores palettes and adds `business_type_preset_id`; one resolver hydrates preview/publication and snapshots publication presentation. | Static public requests remain D1-free. Palette archival preserves assigned rendering; unresolved IDs map to `default`. |
| Branch timezone default | Staff contract sets a branch timezone with `Africa/Cairo` default; `business_pages.timezone` owns the durable zone while schedule rows retain their per-schedule timezone snapshots. | Schedule creation initializes from the selected branch's timezone; changing the branch default does not reinterpret existing absolute scheduled instants. |

## Change rules

- Update this document when the target model, identity boundary, slug/publication/card/media relationship, transaction boundary, or migration mapping changes.
- Update [CODEBOOK](../CODEBOOK.md) only when a domain term or invariant changes; do not duplicate this design there.
- Update the landing migration PRD when product requirements or phase acceptance gates change.
- For local D1 behavior, update the numbered migration and worker/service contract as appropriate; do not edit this document as a substitute for implementation.
- Before schema changes, review the active PRD, local migrations/tests, and relevant provider guidance. Record substantive unresolved trade-offs in an ADR.

## Source references

- [CODEBOOK](../CODEBOOK.md)
- [Architecture map](ARCHITECTURE.md)
- [Landing delivery and Supabase exit PRD](specs/NEXTAP_LANDING_DELIVERY_AND_SUPABASE_EXIT_PRD.md)
- [Local D1 migrations](../infra/cloudflare/d1/migrations/INDEX.md)
- [D1 schema decisions](../infra/cloudflare/d1/SCHEMA_DECISIONS.md)
- [Local worker domain modules](../workers/phase1-foundation/src/domain/INDEX.md)
- [Historical Phase 1 parity inventory](research/PHASE_1_LEGACY_PARITY_INVENTORY.md)

Migration 0017 added `media_asset_renditions` for 1x/2x pairs. Migration 0018 replaces that with one stored file per slot: the table now links a slot photo to its companion file by `role`. A product card photo links to its item-window file (the item window shows it), and a logo links to its larger logo-view file (the customer page's tap-to-enlarge window). Both object keys include the pair digest. Publication copies both validated objects; pages render one `src` per photo, with no `srcset`.

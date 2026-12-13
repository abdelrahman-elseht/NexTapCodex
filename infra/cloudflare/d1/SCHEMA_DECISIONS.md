---
Status: current local D1 schema record; hosted state is unverified here
Owner: NexTap Core engineering
Supersedes: prior chronology-only migration record
Path globs: ["infra/cloudflare/d1/**", "workers/phase1-foundation/src/**"]
Topic tags: cloudflare, d1, schema, migration, publication, owner-service
---

# D1 Schema Decisions

This record distinguishes checked-in local schema and implementation, behavior contracts, and historical/remote evidence. The local migration chain is `0001_local_phase1_foundation.sql` through `0032_business_counter_settings.sql` under `migrations/` (the file table below lists the media migrations; the others are described in migrations/INDEX.md and the sections that follow). These filenames and source files do not prove any migration was applied to a remote D1 database. No live database, R2 bucket, Pages deployment, DNS, or provider configuration is asserted by this document.

## Local schema and migration provenance

Apply the numbered files in order to reproduce the local schema. Migrations are append-only; changes to an existing migration require a new migration rather than editing applied history.

| Migration | Local schema responsibility |
| --- | --- |
| [0001_local_phase1_foundation.sql](migrations/0001_local_phase1_foundation.sql) | Core business/page identity, sections and contacts, slug registry, publication candidate/publication state, media, cards and assignment history, staff identity, audit/idempotency, schedules, catalogs, and operational limits. |
| [0002_local_phase1_domain_contracts.sql](migrations/0002_local_phase1_domain_contracts.sql) | Catalog category/product relationships, schedule records/work, catalog published revision, and legacy business/day profile action aggregate. |
| [0003_local_business_revision.sql](migrations/0003_local_business_revision.sql) | Business/media/card revisions and catalog publication/media reference records. |
| [0004_local_publication_manifest_integrity.sql](migrations/0004_local_publication_manifest_integrity.sql) | Publication manifest integrity fields, plan limits, staff business grants, and takedown events. |
| [0005_business_plan_entitlements.sql](migrations/0005_business_plan_entitlements.sql) | Business plan tier. |
| [0006_owner_branch_contracts.sql](migrations/0006_owner_branch_contracts.sql) | Page tracking settings; feature assignments; Wi-Fi forms/leads; catalog custom fields/options/branch links; slug change requests; staff slug capabilities. |
| [0007_catalog_artifact_activation.sql](migrations/0007_catalog_artifact_activation.sql) | Catalog artifact key/hash/byte metadata and reference reconciliation. |
| [0008_owner_identity_and_grants.sql](migrations/0008_owner_identity_and_grants.sql) | Owner identities, invitations, memberships, `owner_business_grant_state`, `owner_service_settings`, page assignment state/modules, and page grants. |
| [0009_wifi_leads_entitlements.sql](migrations/0009_wifi_leads_entitlements.sql) | `business_feature_entitlements`, independent Wi-Fi lead feature entitlement. |
| [0010_invitation_delivery_outbox.sql](migrations/0010_invitation_delivery_outbox.sql) | Invitation delivery outbox and lookup indexes. |
| [0011_business_brand_and_branch_timezone.sql](migrations/0011_business_brand_and_branch_timezone.sql) | Canonical one-to-one business brand settings and the branch page timezone column, defaulted to `Africa/Cairo`. |
| [0012_profile_palettes_and_business_type_presets.sql](migrations/0012_profile_palettes_and_business_type_presets.sql) | `profile_palettes` registry, palette assignment, and page-scoped business-type preset column. |
| [0013_catalog_product_descriptions.sql](migrations/0013_catalog_product_descriptions.sql) | Bounded bilingual `catalog_products.description_json`. |
| [0014_staff_lifecycle.sql](migrations/0014_staff_lifecycle.sql) | Business `archived_at`, page revision and archive columns, and saved pre-archive availability for reversible staff archive. |
| [0015_pager_push_subscriptions.sql](migrations/0015_pager_push_subscriptions.sql) | Branch page scoped Web Push endpoint and key configuration. |
| [0019_pager_tables.sql](migrations/0019_pager_tables.sql) | Pager table count per operating page and a waiter section and name per connected phone. |
| [0020_static_page_sync.sql](migrations/0020_static_page_sync.sql) | Queue of pages whose static-host copies still need refreshing. |
| [0021_schedule_work_claimed_at.sql](migrations/0021_schedule_work_claimed_at.sql) | Claim time on scheduled transitions, so a claim left by a dead cron run expires. |
| [0027_page_counter_settings.sql](migrations/0027_page_counter_settings.sql) | Counter mode switch per operating page: ring on a loop for every order, or table orders only. |
| [0022_loyalty_counter.sql](migrations/0022_loyalty_counter.sql) | Loyalty stamp cards by hashed phone number, cashier PINs and phones in cashier mode. |
| [0024_loyalty_guest_cards.sql](migrations/0024_loyalty_guest_cards.sql) | One-tap stamps for guest orders and private card links for the guest's own phone. |
| [0016_catalog_product_details.sql](migrations/0016_catalog_product_details.sql) | Bounded bilingual product details JSON on catalog products. |
| [0017_media_asset_renditions.sql](migrations/0017_media_asset_renditions.sql) | Links one private photo asset to its 2x rendition (superseded by 0018). |
| [0018_media_companion_renditions.sql](migrations/0018_media_companion_renditions.sql) | One stored file per slot; links a slot photo to its companion file by role. |
| [0031_media_preview.sql](migrations/0031_media_preview.sql) | `media_assets.preview`: the photo's tiny blurred preview (data URI, at most 1,200 characters, NULL when none). |
| [0034_media_share_images.sql](migrations/0034_media_share_images.sql) | Links a cover or logo photo to its JPEG share copy for link previews (one per photo). |
| [0032_business_counter_settings.sql](migrations/0032_business_counter_settings.sql) | `business_counter_settings.late_after_minutes`: per business, minutes an incoming order may wait for an answer before the cashier screen shows Late (1 to 60, no row means 5). |

For exact table definitions and constraints, the SQL files are authoritative. The schema includes `business_feature_entitlements`, `page_tracking_settings`, `page_feature_assignments`, `wifi_forms`, `wifi_leads`, `slug_change_requests`, `staff_slug_capabilities`, `invitation_delivery_outbox`, and `pager_push_subscriptions`; these are part of the checked-in chain, not proposed additions.

## Migration 0015: pager device subscriptions

`pager_push_subscriptions` is a D1 table because owner-authorized device configuration must survive Worker restarts and be listed, upserted, and removed by branch page. `UNIQUE(page_id, endpoint)` makes reconnecting the same device idempotent within its branch while allowing a device to subscribe independently to another branch. There is no time expiry: subscriptions remain until explicit owner disconnect or push-service 404/410 cleanup, avoiding silent loss of staff devices. The guest request and order payload are never stored; see `pager_order_guard` below for the order limits. Durable Objects are unnecessary because delivery is direct Web Push and rate limiting uses platform bindings; no queue, coordination state, or live connection needs durable object storage. VAPID credentials are Worker secrets and never enter D1; endpoint, `p256dh`, and `auth` are the device configuration required for Web Push delivery. `page_pager_settings.table_count` is a separate one-row-per-page table so pages without a limit carry no row and the guest lookup is one LEFT JOIN. A waiter section is a short range string on the subscription row (`tables`, NULL for every table) rather than a join table: sections are read whole on each order from the 60-second isolate cache and never queried by table. Lowering the count trims sections in the same batch; a section left empty becomes every table so no phone goes quiet unnoticed. A waiter's own tables (migration 0033) are the same string on `counter_cashiers.tables`; a staff phone's subscription carries `counter_lock_id`, and signing in or changing the waiter's tables copies them onto that subscription, so delivery still reads only the subscription row.

`owner_business_grant_state` is a per-business revision fence for owner membership/grant changes. `owner_service_settings` separately records owner-service enablement. Page module assignment state is another boundary, distinct from both business grant revision and page capability grants. A missing service-settings row denies owner operations; missing module assignment means no module is assigned.

## Implemented behavior and boundaries

The worker implementation is under [workers/phase1-foundation/src](../../../workers/phase1-foundation/src/INDEX.md). It owns application authorization, revision checks, idempotent mutations, audit writes, publication generation/verification/activation/rollback, schedules, catalog artifact activation, tracking settings, Wi-Fi lead workflows, and invitation operations. D1 constraints enforce relational integrity and stable uniqueness/state rules. SQL has no triggers or stored procedures; workflow invariants remain in application services.

The local publication flow creates an immutable candidate/snapshot, renders static HTML, writes versioned artifacts and manifests to R2, verifies artifact integrity, then conditionally updates the D1 active-publication pointer. D1 and R2 do not share a transaction: failures must preserve the prior active artifact and leave retry/reconciliation work. Catalog artifacts have their own revision and metadata path; catalog-only activation must not be described as full-page publication. This local implementation does not establish hosted R2, Pages, CDN, or DNS state.

The local database retains `profile_analytics_daily` as a legacy business/day aggregate without branch attribution. Page-scoped tracking selections are stored separately. The approved product direction for GA4 action/item and Cloudflare Web Analytics view reporting still requires Phase 3 provider/account validation; local tables are not evidence that reporting is configured.

## Phase 2 business brand and branch timezone

Decision recorded 2026-12-06.

The Phase 2 staff screen contract distinguishes page-scoped business-type presentation from business-wide brand colors/assets. Migration 0012 adds `profile_palettes`, a staff-managed CRUD registry of bilingual names and validated primary/secondary `#RRGGBB` colors, and changes `business_brand_settings.palette_id` to reference it; it seeds `default`, `olive-ink`, `terracotta`, `harbor`, and `berry`. `default` starts at `#491024` / `#D7AD58`, matching the profile CSS `--wine` / `--gold` values. IDs present in migration 0011 are retained as active legacy palette rows; null or unresolved IDs resolve to `default` at read time. Palette archival is allowed while assigned: existing businesses continue resolving the archived record, but owner selection accepts active palettes only. Palette updates and business assignment use revision compare-and-set; mutation audits are atomic. Asset references still point to undeleted private original/draft media belonging to the same business.

Migration 0026 adds `business_brand_settings.qr_style_json`, the business's profile QR look set by NexTap staff. It is per business (not global and not per page) because a business's branches share one brand and one logo, and staff already manage brand settings there; each branch still gets its own QR for its own `/b/{slug}`. The column is plain JSON checked in the domain (`domain/qr-style.ts`), null for the default look, so most rows stay empty and the Wi-Fi QR's look needs no data. Saving it uses the brand row's revision compare-and-set and an atomic audit, and never republishes pages: the QR is drawn in the browser and is not part of the published page.

Migration 0027 adds `page_counter_settings`, one optional row per operating page with `ring_remote` (0 or 1). It is its own table, like `page_pager_settings`, so the usual page (ring for every order) carries no row and the guest order route reads it in the same LEFT JOIN that already loads the page; saving 1 deletes the row. It is per page because each branch's counter decides for itself, and it is an owner setting (`page:edit`), not a phone setting, so every counter phone of the branch follows it and a cashier phone cannot change it. The order itself is still not stored: the switch only adds `q:1` to the push of a delivery or pickup order.

Migration 0012 also adds `business_pages.business_type_preset_id`, defaulting to `general`. The versioned code registry contains `general`, `restaurant`, `clothing`, `pharmacy`, and `salon`; it is not D1-editable. Assignment uses the page draft revision and an atomic audit, and increments that revision so publication fences observe the change. Presets resolve bilingual catalog/item/cart vocabulary, enabled sections, allowed fulfilment modes, and suggested custom-field definitions. Suggestions never create or replace business catalog fields. One presentation resolver hydrates both preview and publication; publication snapshots retain the resolved preset and palette tokens. Static public requests remain D1-free.

The branch screen contract requires new branches to default to `Africa/Cairo` and lets staff select another zone. Migration 0011 adds `business_pages.timezone TEXT NOT NULL DEFAULT 'Africa/Cairo'`; the canonical setting is used for rows with `page_kind='branch'`. Domain boundaries validate supported IANA zone names. Schedule rows continue to retain their own timezone snapshot and absolute UTC instants; changing a branch's current timezone does not reinterpret existing schedules.

Profile layout templates remain code-owned; the registry still contains only `profile-default`. Palette CRUD is a separate approved contract and does not make layouts mutable. Business-type presets are also code-owned, versioned presentation metadata, while palettes are staff-managed D1 records.

Migration 0013 adds optional bilingual descriptions to catalog products as bounded `description_json`. Owner catalog writes validate English/Arabic keys and a 2,000-character per-language limit, while existing rows read as an empty description. Catalog draft and published product representations carry the field without changing revision or publication boundaries.

Migration 0016 adds `catalog_products.details_json`, defaulting to `{}` and capped at 16 KiB. Product details support bounded localized tags, facts, and included items. Option choices retain legacy strings and localized labels, with optional price deltas and sold-out state. Single-selection defaults must identify an existing value; multi-selection maxima cannot exceed available values. Draft reads and immutable publication snapshots carry these fields through the existing catalog path.

## Behavioral and target invariants

- Stable business/page/card IDs are identities; slugs are route addresses. The owner-approved direct-profile slug policy is indefinite alias retention with no reassignment. `/c/{token}` is a separate tokenized-card route.
- A page's published pointer may reference only a verified publication for that page. Publication rows and card assignment history are append-only by application contract. A D1 candidate or snapshot is not public output.
- Menu remains a separate application. `has_menu` controls the `/b/{slug}/menu` link; Core stores no Menu data or runtime dependency.
- Staff and owner identities remain distinct. Owner membership is business-scoped; page assignment and capability grant checks bound access. NexTap-owned page/template/module assignments remain under staff control.
- Keep shared business settings, branch-local settings, page state, and schedule snapshots separate when they have different scopes or lifecycles. A nested JSON field on a page cannot enforce business-wide consistency, and a schedule's timezone snapshot is not the branch's current default.
- Keep authorization at the domain mutation boundary as well as route admission for sensitive operations. The dedicated slug capability is persisted separately and canonical rename commits alias reservation, page state, request status, and audit as one D1-owned workflow.
- Wi-Fi network settings (name and optional password) use the existing `profile-view` row in `page_sections.content_json` at `wifi`. No QR is stored. No schema migration is needed.
- Wi-Fi lead entitlement is independent of business plan and page assignment. Leads are page/form scoped, idempotent, permission checked, and retained for at most seven days. Skip/non-submission does not store a lead.
- Owner-service business enablement, membership grant revisions, page module assignment revisions, and page grants are separate authorization inputs. Downgrade must preserve private content while blocking disallowed writes/publication.
- D1-owned atomic updates (for example, a state transition with its receipt and audit record) stay within D1 transactions/batches. R2 writes, media transforms, cache invalidation, and provider calls are external effects and require verification/reconciliation.
- Audit mutations are redacted and atomic with the associated mutation where the operation contract requires it. Phase 2 specifies 90-day audit retention and at-most-seven-day diagnostics; local schema alone does not prove cleanup execution or hosted retention.
- Recovery objectives and provider/platform freshness remain targets until supported by recorded operational evidence. Never label a local test or checked-in binding as remote proof.

## Historical evidence and remote status

Historical Supabase migrations and tests are referenced by the [Phase 1 legacy parity inventory](../../../docs/research/PHASE_1_LEGACY_PARITY_INVENTORY.md). They explain compatibility requirements such as stable UUID identities, slug aliases, publication immutability, inventory history, and media privacy. Supabase paths cited by that record are historical references and may not exist in this checkout; they do not define the current local physical schema.

Older D1 notes describing a three-file `0001`-`0003` chain applied to development/staging or describing `0008` as a future, unapproved migration are superseded by the checked-in chain listed above. This document does not claim whether any numbered migration is applied remotely. Current sequencing is Phase 1 local domain/API/runtime, Phase 2 local interfaces and acceptance, and Phase 3 staging acceptance plus isolated production deployment. “Phase 4.5” refers only to historical owner-service contract terminology.

## Current evidence and source references

- [Migration series index](migrations/INDEX.md)
- [Local D1 source index](INDEX.md)
- [Data model](../../../docs/DATA_MODEL.md)
- [Architecture](../../../docs/ARCHITECTURE.md)
- [Current rebuild sequence](../../../docs/REBUILD_EXECUTION_PLAN.md)
- [Phase 2 execution contract](../../../docs/specs/NEXTAP_PHASE_2_EXECUTION_SPEC.md)
- [Phase 3 execution contract](../../../docs/specs/NEXTAP_PHASE_3_EXECUTION_SPEC.md)
- [Historical Phase 1 parity inventory](../../../docs/research/PHASE_1_LEGACY_PARITY_INVENTORY.md)

Update this record when a new migration or material data-boundary decision changes the local schema or its application-owned invariants. Keep remote deployment claims in dated operational evidence, not inferences from migration files.

## Migration 0014: reversible staff lifecycle

Migration 0014 adds `archived_at` to businesses and pages plus page revision and saved availability columns. D1 rejects foreign-key toggling and writable-schema edits, so the existing `businesses.status` check remains unchanged; archive stores `status='inactive'` with a non-null `archived_at`, while staff reads expose the effective status `archived`. Restoring returns the storage status to `active`. This preserves existing business foreign keys and records while implementing reversible archive behavior. The two saved page states remain independent so restoring a business does not expose an individually archived page. No publication, slug, owner membership, or card row is deleted. Card replacement uses the existing card state, assignment history, revision, and audit tables in one D1 batch; history reason `replaced` identifies the old-card disable transition.

## Staff lifecycle archive decision (2026-12-07)

Decision recorded 2026-12-07.

- No hard deletes. Businesses and pages/branches are archived and restored, never removed; archive is reversible and staff-only.
- Each archive or restore is revision-fenced, requires a reason of 1 to 500 characters, and writes its audit event atomically with the state change (`business.archive`/`business.restore`, `page.archive`/`page.restore`).
- Restoring a business returns its pages to their saved pre-archive availability; restoring a page returns its saved availability. Neither releases slugs, aliases, publications, or owner memberships.
- Cards are never deleted: a card is disabled (with history) or replaced through the atomic card replacement batch.
- Archived businesses and pages are omitted from static export. The export query requires `p.archived_at IS NULL` and business `status='active'`; archive also sets `availability_state='unavailable'`.

Migration 0017 adds `media_asset_renditions` to associate a private photo's 1x media asset with its 2x asset. Both renditions must be valid AVIF files at the exact slot dimensions and each may use up to 16,000 bytes. The upload boundary validates both files before storing either. The pair digest keeps independent uploads from changing an existing pair when one rendition happens to have identical bytes. Publication preserves both renditions for customer `srcset`. Older assets without a relation remain valid.

Migration 0018 replaces the 1x/2x pair with one stored file per slot, at the slot's exact size and under that slot's byte cap (`media-slots.ts`, at most 25 KiB). Former 2x assets are soft-deleted (development data only). `media_asset_renditions` is recreated with `role` in (`item-window`, `logo-view`): a product card photo (slot `catalog`, 350×440) links to its item-window file (604×302, the owner's second crop), and a logo (222×222) links to its logo-view file (480×480) for the customer page's tap-to-enlarge window. Both files of an upload are validated before either is stored; the pair digest keeps a slot file with a different companion a separate asset. A companion slot is never uploaded on its own.

Migration 0031 adds nullable `media_assets.preview` (CHECK length <= 1200): a blurred preview: about 16 px on the long side, a WebP data URI of at most 900 characters, made in the owner's browser from the decoded pixels at upload (`browser-media/blur-preview.ts`) and sent as the `preview` form field. The Worker never decodes or encodes it; `domain/media-preview.ts` checks the string only (data URI prefix, at most 1,200 characters, base64 that decodes, matching WebP or AVIF signature) and a missing or invalid preview is stored as NULL without failing the upload. Only the slot photo carries one (never its companion). The customer page paints it under gallery, gallery-window and services photos (`.pv` class, inline `background-image`) and carries it once per media id for catalog cards (`SiteData.previews`); the cover, logo, icons and item-window photo never use it. Photos uploaded before 0031 have none and show as before; there is no backfill job.

Migration 0034 adds `media_asset_share_images` (owner-approved 2026-12-13): WhatsApp shows no AVIF or WebP link preview, so a cover or logo upload may bring a JPEG share copy as the multipart `share` field. The owner's browser cuts it from the owner's crop with the canvas (cover 1200×630, logo 600×600, `SHARE_IMAGE_PIXELS`) and lowers the JPEG quality until it fits 150 KiB (`SHARE_IMAGE_MAX_BYTES`); a browser that cannot make one uploads the photo without it. The Worker never decodes or encodes it: `validateShareJpeg` checks the declared type, the cap, the JPEG start/end markers and the frame header's exact size, and image/jpeg is accepted only there (any other slot answers `unexpected_media_share`). Every file of the upload is checked before any is stored. The copy is a private `media_assets` row (`content_type` image/jpeg, `.jpg` key) linked by its own table because `media_asset_renditions` allows one companion per photo and the logo already has its logo-view file. It is hidden from the owner's library, cannot be deleted on its own, and is retired with its photo (or when the photo is uploaded again with a new copy). Publication copies it with the photo (`/media/<publicId>.jpg`, image/jpeg) and the page's `og:image` prefers it, with its type and size, over the AVIF/WebP file; the bundled demo photos keep their JPEG twins. Photos uploaded before 0034 have none; there is no backfill job and no server-side image work.

## Migration 0020: static page sync queue

`static_page_sync(page_id, queued_at)` marks a page whose static-host copies in `PUBLIC_OUTPUT` (`b/<slug>` for every slug the page has) may differ from D1. The row is written inside the same batch as the change that makes them stale (publish activation, rollback, availability, page or business archive, slug change), so a crash after that batch cannot lose the refresh. The request refreshes the copies right away and deletes the row only when `queued_at` is unchanged; the cron refreshes rows left behind (`domain/public-static-host.ts`). The copies are derived data: D1's publication pointer stays the source of truth.

## Migration 0021: schedule work claim time

`page_schedule_work.claimed_at` records when a cron run claimed a transition. A run that dies after its claim (CPU limit, deploy) leaves the row `claimed`; once the claim is 15 minutes old (`STALE_CLAIM_MS` in `domain/schedules.ts`) the next run takes it again. A claim is a compare-and-set on `state` and `claimed_at`, so two runs cannot both take the same row. Rows claimed before the column existed have NULL and count as stale. A slow first run that comes back cannot publish twice: activation is conditional on the page's publication pointer and on the work row still being `claimed`. No new index: `page_schedule_work_due_idx(state, due_at_utc)` covers the stale-claim lookup.

## Migration 0022: loyalty stamps and cashier mode

Guests are found by phone number with no SMS, so the number is the card's key, but it is never stored in readable form: `loyalty_cards.phone_key` is HMAC-SHA256 of the business id and the normalized number under the Worker secret `LOYALTY_PHONE_KEY`, so the same number gives a different key in each business and a copy of D1 alone cannot list numbers. Only `phone_last3` is kept for the cashier to check. Removing a guest deletes the card and its events. `stamps` and `rewards_redeemed` live on the card so a lookup is one row; `loyalty_events` is the history behind the undo, the daily view and the per-cashier cap, and the cron deletes events older than 90 days without touching the card's counts. `UNIQUE(business_id, idempotency_key)` makes a double tap give one stamp or one free item. Stamp, undo and free item are conditional writes in one batch (the gap between stamps, the latest stamp only, the count of free items the cashier confirmed), so two phones acting on the same card at once cannot give two. `counter_cashiers` keeps a PBKDF2 salt and hash per PIN and its own wrong-try count; `counter_locks` is keyed by the SHA-256 of the cashier-mode cookie, so the cookie itself is never stored, and carries the phone's wrong-try count and the cashier signed in. One `loyalty_programs` row per business: no row means the defaults (off, 8 stamps, 30 minutes between stamps). The line under the guest's optional WhatsApp number at checkout is three columns on that row (`phone_line_mode`, `phone_line_en`, `phone_line_ar`, migration 0030), not a settings JSON, because the program has no JSON column and the choice is a closed set with two bounded texts; the published page carries the resulting text (`loyalty` in its site data, from `domain/loyalty-page-line.ts`), so a change reaches a page at its next publish. Durable Objects are not needed: no live connection or coordination state is held.

## Guest order limits (`0023_pager_order_guard.sql`)

Owner-approved 2026-12-12: one order per phone every 2 minutes, at most 3 waiting orders per table (an order stops waiting when staff tap Done or Ignore, or after 10 minutes), and a flag on a phone's orders after staff ignored one of its orders or it was stopped in 3 different minutes within a day. The Workers rate-limit bindings only count per 10 or 60 seconds and cannot see staff marking an order done, so the state is a D1 table. A row carries no items, name or note: only the page, the table, `device_key` (32 hex characters of SHA-256 over the page id and the phone's random `nx_pager` cookie id, or its IP without one, so a phone cannot be followed across pages), the state and a millisecond time. The check and the write are one D1 batch per order (a stats read, a conditional insert, and a 'blocked' insert at most once a minute per phone); a ring that reaches no phone deletes its row. The existing per-IP, per-page and idempotency rate limiters still run first. Rows older than 2 days are deleted by the hourly cron, 2000 a run. Durable Objects are not needed: the counts are a few indexed rows per order.

## Migration 0024: order stamps and the guest's own card

Delivery, pickup and table orders sent through NexTap may carry the guest's WhatsApp number. The number travels to staff only inside the push (never stored); when the business has loyalty on, `loyalty_order_claims` keeps the same keyed hash as `loyalty_cards.phone_key`, the last 3 digits and the first name, so staff stamp the order with one tap and never type the number. One stamp per order (`stamped_at`), within 24 hours; rows go after 2 days. The guest's phone gets a card token with the order: the card's phone key plus a 16-byte HMAC of the business and that key under `LOYALTY_CARD_KEY` (or `LOYALTY_PHONE_KEY` when unset), 64 characters. Nothing is stored for it (migration 0025 removed the stored token hash and `loyalty_card_links`), so making or using a link costs no write, and the same guest always gets the same token, so the phone keeps its count without asking again. The public page asks for a card only with a token (POST, never in an address), checks the signature for the page's own business and then reads one row, so nobody can read a card by typing a phone number or move a token to another business. Removing the guest deletes the card, so its token then shows nothing. Setting a new `LOYALTY_CARD_KEY` switches every token off at once (after a leak) without touching cards. Stamping an order also marks its order-limit row done, so staff need no second tap.

The hourly cleanup of `loyalty_events`, `loyalty_order_claims` and `pager_order_guard` walks each table in rowid order (the order rows were written) and deletes the oldest rows older than the cutoff, a bounded batch at a time, until a batch comes back short or the run's round limit is reached. So none of these tables needs an index on its time column (migration 0025 dropped three); each index costs one more written row on every insert and every delete. Without SMS a guest can type someone else's number on an order; staff stamp only when the number matches the WhatsApp chat, and a wrong stamp shows the other guest's count only, never a number or name.

## Migration 0028: sold out today

Owner-approved 2026-12-12. `catalog_sold_out` holds one row per branch page and product that has run out today, with `until_utc`, the next 04:00 in the branch's time zone. It is not part of the catalog draft: marking an item sold out must not need a catalog publish or bump the catalog revision, and a linked branch can run out of an item that its source branch still has. Publication and owner previews add `soldOutUntilUtc` to the product; the guest page compares it with the clock, so an item comes back at 04:00 with no cron write and no republish. Writing a row deletes the page's rows that already turned off, so the table stays the size of today's list. Schedules were not used: a new schedule kind needs a table rebuild for its CHECK constraint, and each mark would add scheduler work rows.

## Migration 0032: late orders

Owner decision 2026-12-12: an incoming order nobody answered (Confirm or Ignore) within X minutes shows a red Late badge on the cashier screen, and X is the owner's setting per business. `business_counter_settings(business_id, late_after_minutes, updated_at)` is one optional row per business, so a business that never chose carries no row and reads 5 (`domain/late-order.ts`). It is per business, not per branch like `page_counter_settings`: the wait is a house rule, and a cashier phone reads it through its own page's cashier route. The CHECK (1 to 60) repeats the Worker's validation so no write path can store another value. Orders are still not stored: the rule compares an order's arrival time on the phone with this number, and an order counts as answered when staff confirm, ignore or stamp it on that phone. The row is removed with its business (`ON DELETE CASCADE`).

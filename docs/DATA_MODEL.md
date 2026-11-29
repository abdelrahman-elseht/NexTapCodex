---
Status: current model and active Cloudflare migration target
Owner: NexTap Core engineering
Supersedes: none
Path globs: supabase/**, src/lib/business/**, src/lib/cards/**, src/lib/auth/**, src/lib/media/**, workers/**, infra/cloudflare/**
Topic tags: database, migration, publication, authorization, cards, media, routing
---

# NexTap Core Data Model

This document distinguishes the documented current data model from the active Cloudflare target. It is a logical map, not a physical schema definition. This clean rebuild worktree intentionally contains no legacy source tree, SQL migrations, or customer data. References to those files describe prior parity evidence and must not be treated as files in this checkout or as a request to restore the old implementation. Use the active Cloudflare contracts and stories to implement the target. Cloudflare development and staging resources exist, and candidate D1 migrations `0001`-`0003` are applied there; that does not mean the replacement application runtime or full target schema is implemented or approved. Target requirements follow the [Landing Delivery and Supabase Exit PRD](specs/NEXTAP_LANDING_DELIVERY_AND_SUPABASE_EXIT_PRD.md) plus owner-approved phase decisions that explicitly supersede conflicting clauses.

## Authority and current stage

| Concern | Current source of truth | Target direction |
| --- | --- | --- |
| Domain terms | [CODEBOOK](../CODEBOOK.md) | Preserve business ID, page, slug, alias, draft, publication, and card-token meanings. |
| Target runtime ownership | [Target architecture map](ARCHITECTURE.md) | Implement the Cloudflare runtime boundaries directly; the legacy implementation is only a documented compatibility baseline. |
| Product and migration requirements | [Landing delivery PRD](specs/NEXTAP_LANDING_DELIVERY_AND_SUPABASE_EXIT_PRD.md) | D1 owns mutable Core records; R2 owns immutable publication output and public media; KV is a non-authoritative lookup cache. |
| Current relational behavior | `supabase/migrations` and `supabase/tests` | Port behavior to application services and integrity constraints; do not copy SQL procedures as the target design. |

Supabase is the documented compatibility baseline from the prior implementation. This task has no Supabase credentials/source access and does not migrate customer data. Cloudflare is the active destination. Phase and staging evidence in this worktree is historical evidence for those dates; use fresh evidence for the new implementation.

## Current logical model

The current model was introduced in `supabase/migrations/202610080001_initial_schema.sql` and extended by later migrations. The following is a conceptual inventory; exact columns, checks, RLS policies, and RPC behavior are defined only by those migrations.

| Concept | Current representation | Relationship and role |
| --- | --- | --- |
| Staff identity/admission | Supabase Auth user plus `public.owner_users`; later `private.admin_admissions` and an `admin_role` capability | Internal NexTap staff only. It is not business-owner self-service identity. Authorization is implemented through current application checks and database policies. |
| Business | `public.businesses` | Stable UUID identity, shared profile metadata/provider profiles, and active/archive lifecycle. A business can have a main page and branch pages. |
| Page | `public.business_pages` | Belongs to a business; has a canonical public slug, page type/template, optional parent/branch data, active state, draft revision, and current published-version pointer. |
| Draft sections | `public.page_sections` | Ordered, enabled section records attached to a page; typed by section kind with structured JSON content. Current content size and shape constraints are in migrations. |
| Publication | `public.page_publications` | Immutable snapshot associated with a page and monotonically increasing version. A page points to its active snapshot. The snapshot contains publication-ready business/page/section data. |
| Slug history | `public.page_slug_aliases` | Previous slugs resolve to their original page after a rename. The slug is a route address, not an identity. |
| Card batch and card | `public.card_batches`, `public.cards` | A batch groups manufactured card inventory. A card has a stable token and serial, lifecycle state, and optional current page assignment. |
| Card transition history | `public.card_assignment_history` | Records assignment/status transitions, actor, reason, and time; card identity is retained. |
| Media metadata | `public.media_assets`, private publication-media references | Tracks business media metadata and the relationship between immutable publications and retained objects. Actual bytes are in Supabase Storage today. |
| Audit and idempotency | `public.audit_logs` and private operation receipts/request records | Records administrative actions and makes sensitive inventory operations retryable without duplicate effects. Exact private support tables are migration-defined. |

Important current behaviors include immutable publication rows, a page pointer to its active publication, application and database authorization, atomic draft operations, append-only card history, private media objects readable only when a current publication references them, and idempotent card-batch operations. Use the migrations and their SQL contracts for exact semantics; this table is not a replacement for them.

## Target identity and relationships

The target model retains stable IDs across the migration. Public identifiers must never become primary identity merely because they appear in URLs.

| Target concept | Identity and relationship | Integrity responsibility |
| --- | --- | --- |
| Business | Stable opaque Core business ID; parent for one main page and zero or more branch pages | Enforce valid business lifecycle and one main page. Admin-only application services authorize access. |
| Page | Stable opaque page ID; belongs to one business and may belong to a parent page for branch grouping. The target D1 row stores its existing template and a registered `palette_id`, defaulting to `olive-ink` for existing pages. NexTap staff own both presentation assignments; owner-service capabilities do not grant permission to change them. | Enforce business relationship, page type, branch uniqueness where required, registered template and palette IDs, and valid active-publication reference. |
| Canonical slug | Globally unique route name for a page | Application validates normalized slug syntax and reserves it atomically. Database unique constraints prevent collisions. |
| Slug alias | Historical slug mapped to the same stable page ID | Aliases cannot point to a different page after creation and cannot be reclaimed by a new page. A rename reserves the old canonical slug as an alias in the same logical operation. |
| Draft | Mutable admin editing state for a page, including ordered sections and associated business-level values | Only application-level admin authorization can read/write it. Draft data must never be published from public storage or public cache paths. |
| Publication | Immutable JSON snapshot of the complete public page projection, including the page template and `page.paletteId`, stored in D1 and keyed by publication ID and page/version. The registered templates are `cafe`, `restaurant`, `salon`, `professional`, and `retail`; registered palettes are `olive-ink`, `terracotta`, `harbor`, and `berry`. Snapshots predating palettes resolve to the registry default `olive-ink`. | Version uniqueness and immutability are integrity constraints. The selected template and palette are resolved during artifact generation into canonical static HTML and styles. The manifest records byte length and SHA-256, plus referenced media artifacts. Public profile delivery does not render the template or palette at request time. The current-publication pointer can only refer to verified generated artifacts for that page; a D1 snapshot alone is not a verified public artifact. |
| Card batch | Stable batch ID plus required unique `batch_code`; new target-created batches use the `BATCH-*` convention | Preserve imported legacy batch codes exactly. Target-only rows that predate the code receive `BATCH-MIGRATED-<id>`. Batch codes are manufacturing identifiers and must remain available to admin and export workflows. |
| Card | Stable card ID plus permanent opaque token and manufacturing serial; optional assigned page and batch | Token and serial uniqueness, valid status, and assignment references are constrained. Authorization, eligible-page rules, transitions, and idempotency live in application services. |
| Assignment history | Append-only record relating a card to old/new page and status, actor, reason, and time | Preserve auditability; do not rewrite prior transitions to represent current state. |
| Media asset | Stable media record and content hash; owned by a business and referenced by draft/publication data | Validate ownership, object key, format, size/dimensions, and publication reference before it is made public. |
| Admin identity/capability | External identity-provider subject mapped to allowed Core capabilities | Cloudflare Access controls entry to the admin host; application services still authorize every operation. Do not infer an admin role from user-editable profile metadata. |
| Audit event | Actor, operation, entity reference, bounded metadata, and timestamp | Append-only by application convention and constrained references where appropriate. Never store secrets, full card tokens, or uploaded content in audit details. |

In the current system, business owners do not directly administer landing pages and Core is operated by NexTap staff. The approved Cloudflare Phase 4.5 target adds a separate owner-service identity and membership model, with authorization bounded by NexTap-owned page assignments. It adds no Menu-owned entity, Core order, payment, or inventory reservation state. See [Phase 4.5 target owner-service model](#phase-45-owner-service-target-model).

## Phase 4.5 Owner-Service Target Model

The approved Phase 4.5 amendment adds an owner/editor boundary without changing the current staff-admission model. D1 stores verified owner identities separately from `staff_identities`; an identity's issuer and subject are unique, and its canonical email key is matched to an exact invitation by application services. Invitations expire after seven days, are single-use, and store only a token hash. Membership is business-scoped and distinguishes `owner` from `staff`. Owner membership covers current and future business pages. Staff membership has explicit page/capability grants and does not automatically cover pages created later.

NexTap-owned state remains authoritative. `owner_service_settings` stores the per-business switch, default off, and a grant revision. Staff authority is represented by page-scoped capabilities. Page module assignments are distinct from grants and have both per-module revisions and a page-wide assignment revision. Assignment or entitlement downgrade preserves private content and blocks affected edits/publication until an administrator resolves the impact. A catalog is available only with explicit page assignment; it does not use or alter `has_menu`.

`owner_page_drafts` stores a private versioned document per page. It is an allowlisted overlay for content and order within existing NexTap-defined sections, not a replacement for Core-owned page or section identity/schema. Reads and publication candidates compose it with current page, section, and contact state. Owner saves advance both the overlay and shared page draft revisions atomically, so a concurrent NexTap edit produces a revision conflict. `page_schedule_jobs` stores page-local schedule state, an explicit all-day flag, and the selected local time, UTC offset, and UTC instant for dated transitions. `page_schedule_work` records generation-fenced due work with a unique operation ID. `page_catalogs` and `catalog_products` store a page-scoped, separately revisioned catalog with integer EGP minor-unit prices, independent product and price visibility, and structured options/status labels. `profile_analytics_daily` stores only business-level UTC-day totals for `whatsapp`, `phone`, and `directions`, combining main-page and branch actions. Each accepted action increments the aggregate directly, with no event row, page-level breakdown, or visitor identifier. The 100-product maximum is enforced by the service because the D1 schema has no triggers or cross-row count constraint. Missing service settings deny owner operations; missing assignment rows mean no module is assigned.

Publication remains on the existing `publication_candidates`, `page_publications`, and `business_pages.published_publication_id` path. `owner_publication_intents` binds an owner candidate to its draft, grant, assignment, and optional catalog revisions. `owner_catalog_publications` associates verified content-hash metadata with an existing immutable page publication. Multiple publications may reference the same payload key when unchanged catalog content is reused. Owner activation rechecks identity, membership, service switch, current grant and assignment revisions, and artifact verification before using the existing conditional activation operation. A candidate or D1 snapshot alone is not public output.

Owner mutations use stable idempotency receipts and atomic redacted audit writes. Receipts reject reuse of an actor/operation/key with a different request fingerprint. Audit retention is 90 days under the approved Phase 4.5 policy. Authorization, verified-email normalization, capability ceilings, revision increments, schedule overlap/DST rules, product cap, immutable artifact transitions, and retention cleanup remain service responsibilities. See [the owner-service execution spec](specs/NEXTAP_PHASE_4_5_OWNER_SERVICE_EXECUTION_SPEC.md#part-2-data-and-service-contract) and [D1 schema decisions](../infra/cloudflare/d1/SCHEMA_DECISIONS.md).

## Publication and storage boundary

The target separates mutable admin state from the public read model:

1. Application services validate an authorized draft and its media references.
2. The publisher creates an immutable JSON publication snapshot in D1. In Phase 3, the renderer generates canonical public HTML from that snapshot and writes the HTML, manifest (including byte length and SHA-256), and referenced media to R2 using versioned keys. JSON in R2 is not the canonical public delivery artifact.
3. The publisher verifies object existence, hashes, and all referenced public derivatives before changing the active publication metadata/pointer.
4. It updates stable URL artifacts and cache/purge metadata as required by the route design proven in the migration PRD. A failed step leaves the prior publication usable.
5. Rollback selects a retained immutable version and restores the stable public route to it; it does not reconstruct a version from a mutable draft.

D1 and R2 do not share a transaction. Therefore D1 must never point at an unverified object set. Publication state should distinguish staging/incomplete work from active verified output, and reconciliation must detect orphaned versions or stale pointers. Do not expose drafts, private originals, upload credentials, or unpublished snapshots through public buckets or cache keys.

The public profile hot path is a static/CDN delivery requirement in the [migration PRD](specs/NEXTAP_LANDING_DELIVERY_AND_SUPABASE_EXIT_PRD.md). D1 is not queried per profile visit. KV is only a non-authoritative fallback lookup cache and must not decide canonical slug ownership, card status, revocation, or access authorization. R2 holds immutable generated HTML and content-hashed media; stable public URLs have explicit freshness and invalidation behavior. Exact object-key and routing mechanics remain open separately from the approved artifact type.

Profile views use the Cloudflare Web Analytics beacon, subject to proof that the selected account's GraphQL dataset can provide daily profile-path totals for a business. Optional `CLOUDFLARE_WEB_ANALYTICS_TOKEN` is consumed during static HTML generation. When unset or blank, the renderer omits the beacon. When set, the renderer embeds the token as a public site identifier in the generated HTML; do not log it. Normal publication, scheduled publication, rollback rendering, and admin Pages exports use the same renderer setting. The beacon does not trigger a Core Worker or D1 operation on the public profile route. Action clicks send a same-origin best-effort signal to the profile action Worker route. The Worker resolves the route to an eligible page only transiently, then increments the business-level `profile_analytics_daily` aggregate. Main-page and branch actions merge, with no page or slug retained in analytics records or returned as a report breakdown. This work occurs only after an action and does not gate navigation. Owner reports combine daily business-level action totals with view data only when the Cloudflare query is available; otherwise view values are represented as unavailable.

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
| Publication candidate | Private snapshot tied to current business/page revisions; target-only, append-only Phase 2 state with no active page pointer | Artifact/media generation, verification, or public activation, which Phase 3 owns. |
| Slug ownership | Canonical slug and immutable historical aliases | Cache freshness or edge routing implementation. |
| Publication registry | Publication ID/version, immutable artifact keys, manifest/hash, publish actor/time, verified/active state | HTML serialization, image transforms, non-transactional object orchestration. |
| Card inventory | Batches, cards, token/serial, status, assignment, revision/idempotency identifiers | Permission policy, eligibility workflow, QR drawing/export formatting. |
| Audit and operation records | Administrative audit entries and bounded idempotency receipts needed for safe retries | Request-specific control flow or large payloads. |
| Admin identity mapping (if needed) | Stable external subject identifier and minimal capability/allowlist mapping | Authentication/session issuance; Cloudflare Access remains the edge identity gate. |

Use database constraints for relational integrity, uniqueness, allowed states where stable, and referential safety. Keep authorization decisions, publication sequencing, card transition rules, slug rename workflows, media processing, and cross-service coordination in typed application services. Do not add SQL stored procedures, triggers, Redis, Durable Objects, or a second database unless an observed requirement proves they are necessary and the architecture contract is revised.

For transaction design, group only the D1-owned changes that must be atomic (for example a canonical-slug rename plus alias reservation, or a card state plus its history/audit record). Keep R2 upload, image processing, cache purge, and other external effects outside D1 transactions. Use idempotency keys and reconciliation for operations spanning D1 and R2. The exact D1 transaction API and batch size limits must be verified against current Cloudflare documentation during schema implementation.

## Media model and lifecycle

Supabase Storage and `public.media_assets` are current. The target uses R2 for versioned publication output and public derivatives on `media.nextap.services`; private originals/drafts remain outside public access. Each public derivative should be content-addressed and immutable. Replaced media is deleted, with its derivatives and obsolete metadata, after its replacement is verified active and no active publication references it. Replaced image bytes are not retained for backup or rollback; an older snapshot can therefore be reactivated without its deleted image, which is omitted until the business supplies a replacement.

The current AVIF upload acceptance and publication-registration behavior has had a mismatch; review `supabase/migrations/20261028070727_allow_avif_business_media.sql`, the publication-media migrations, and media tests before making format decisions. The migration PRD currently favors compatible WebP output and requires real-file testing before AVIF is retained as an output format. Do not infer format support from a file extension alone.

## Migration and reconciliation rules

1. Inventory current tables, constraints, indexes, RLS policies, RPC behavior, Storage objects, Auth admissions, and audit/inventory operations from every migration and test. The current migrations are the source; this document is not a substitute for a migration-by-migration map.
2. Define target IDs and deterministic mappings before copying data. Preserve business/page IDs, canonical slugs, all aliases, publication IDs/versions, card tokens/serials, assignment history, audit references, and media ownership where compatible.
3. Make imports repeatable and idempotent. Re-running an import must not duplicate a business, publication, card, history record, or object.
4. Compare source and target counts plus per-record hashes/behavior for all active pages, publications, aliases, cards, assignments, media references, and required admin state. Explain every mismatch.
5. Test authorization and negative access cases independently; successful migration counts do not prove tenant/admin isolation.
6. Reconcile final deltas before cutover. Preserve the old source and verified exports for the rollback window; do not disable Supabase until the PRD's final exit criteria pass.

## Open design decisions

These are intentionally not guessed in this document. Resolve and record them in the migration PRD or an ADR before the related schema/contract is implemented.

| Decision | Why it remains open | Required evidence/owner |
| --- | --- | --- |
| Final D1 table layout and field types | The current schema has evolved through migrations and the target should not be a mechanical copy. | Migration inventory, query/write paths, expected scale, and database contract tests. |
| Admin identity provider and subject mapping | Access protects the host, but the Core capability mapping and recovery lifecycle still need an explicit identity design. | Staging Access configuration, sign-in/MFA/recovery tests, least-privilege role map. |
| Exact public artifact key/routing shape | The `/b/{slug}` static-hit constraint and `/menu/*` coexistence must be proven on the real hostname. | Phase 0 routing test and measured worker invocation/cache behavior. |
| Publication invalidation/freshness mechanism | R2, D1, KV, and CDN do not share atomic commits; deactivation and rename need bounded stale behavior. | Measured purge semantics, failure injection, stale-state tests, approved freshness SLO. |
| Media derivative formats | Device support and image quality/performance must be balanced. Replaced-image deletion and the missing-image rollback behavior are owner-approved. | Representative real images, low-end-device decode/performance evidence, image-format tests. |
| Audit/idempotency retention | Required operational history and storage/cost policy are not fully specified here. | Admin requirements, recovery drills, and the approved retention schedule. |

## Change rules

- Update this document when the target model, identity boundary, slug/publication/card/media relationship, transaction boundary, or migration mapping changes.
- Update [CODEBOOK](../CODEBOOK.md) only when a domain term or invariant changes; do not duplicate this design there.
- Update the landing migration PRD when product requirements or phase acceptance gates change.
- For current Supabase behavior, add or update migrations and SQL contract tests; do not edit this document as a substitute.
- Before a schema implementation, review this document with the migration PRD, current migrations/tests, and the relevant Supabase/Cloudflare provider guidance. Record substantive unresolved trade-offs in an ADR.

## Source references

- [CODEBOOK](../CODEBOOK.md)
- [Architecture map](ARCHITECTURE.md)
- [Landing delivery and Supabase exit PRD](specs/NEXTAP_LANDING_DELIVERY_AND_SUPABASE_EXIT_PRD.md)
- Initial model and policies (`supabase/migrations/202610080001_initial_schema.sql`)
- Slug aliases (`supabase/migrations/202610080002_publish_and_slugs.sql`)
- Immutable publications (`supabase/migrations/202610080005_immutable_publications.sql`)
- Card manufacturing/idempotency (`supabase/migrations/20261008171345_external_printer_batches.sql`)
- Publication media privacy (`supabase/migrations/20261024021635_publication_media_privacy.sql`)
- Internal admin capabilities (`supabase/migrations/20261024020834_internal_admin_capabilities.sql`)
- Current database contracts (`supabase/tests`)

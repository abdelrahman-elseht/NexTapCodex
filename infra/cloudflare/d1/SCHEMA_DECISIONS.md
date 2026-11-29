---
Status: approved contracts recorded; physical schema remains subject to the listed review gates
Owner: NexTap Core engineering
Supersedes: none
Path globs: ["infra/cloudflare/d1/**", "tests/fixtures/phase1-d1/**", "tests/unit/phase1-d1-schema.test.ts"]
Topic tags: cloudflare, d1, schema, migration, parity
---

# Phase 1 D1 Schema Decisions

This record captures approved Phase 1 contracts and their physical representation. It is not owner approval of the complete schema or data-import contract. Migrations `0001_phase1_core_schema.sql`, `0002_permanent_slug_aliases.sql`, and `0003_approved_page_publication_contracts.sql` are applied to development and staging; keep them immutable. Migration `0003` adds the approved page-level Menu flag.

## Approved owner decisions

- Preserve the owner-approved profile link contract at `/b/{slug}/menu`. This supersedes conflicting URL wording in the Landing Delivery PRD, which has not been revised. The Menu application remains separate. Phase 1 does not implement a Menu page, menu data, or a Core runtime dependency.
- Every existing profile slug and direct-profile QR/NFC destination must continue resolving to the same profile indefinitely. This supersedes the conflicting post-cutover retention clause in the Landing Delivery PRD. A historical slug remains an alias to its original page and is never reassigned. This does not change tokenized card routes.
- Recovery objective: RTO is 4 hours. This schema record does not claim the objective has been measured or proven.
- RPO is owner-approved at a maximum of 24 hours of data loss. Backup capability and operational attainment of this objective remain unproven pending a representative restore rehearsal and validation of backup cadence.
- `has_menu` is page-level state, defaults to false, and is copied into each immutable publication snapshot as `page.hasMenu`.
- The version-1 contact projection is stored only inside each immutable publication snapshot. It contains published contact values, never a separately indexed or mutable projection; draft contact configuration remains page state.
- Staff capabilities are global and initially match legacy roles: administrator=`read, edit, media, publish, inventory, export, delete`; publisher=`read, edit, media, publish`; editor=`read, edit, media`; inventory=`read, inventory, export`; auditor=`read`. Unknown/unadmitted staff and unknown roles are denied. Every business operation must name an explicit business target.

## Physical model candidate

Migration `0001` uses application-supplied text IDs and timestamps, relational foreign keys, uniqueness constraints, stable-state checks, and query indexes. It covers businesses, pages/branches, ordered draft sections, slug ownership, immutable-publication metadata, media references, card batches/cards/assignment history, audit events, and idempotency receipts. JSON is stored as validated text with candidate byte limits. `0002` constrains slug registry rows to `canonical` or `alias`; historical aliases have no expiry field and are retained as resolvable rows. Forward migration `0006` adds required unique `card_batches.batch_code` values constrained to the `BATCH-*` prefix; target-created batches must supply this code. Existing target-only rows receive deterministic `BATCH-MIGRATED-<id>` placeholders, while imported legacy values must be preserved exactly. Phase 2 migration `0007` adds append-only private publication candidates, bound to business/page revisions and excluded from legacy source-import rows; Phase 3 verifies artifacts and creates/activates real publication records.

The SQL has no triggers or stored procedures. Application services must implement authorization, alias creation on rename, publication verification and activation, append-only publication/card/audit history, revision conflict handling, idempotency semantics, and cross-service D1/R2/KV coordination. SQL constraints provide integrity checks; they do not make rows immutable against a privileged application writer.

## Legacy parity facts

- Businesses/pages have stable UUID identities; slugs are route addresses. Branch pages belong to a business and may reference a parent page.
- Legacy slug rename records the previous slug against the same page and rejects collisions. Owner decision now fixes retention to indefinite and forbids reassignment.
- Draft writes validate revisions and commit related changes atomically. The D1 candidate carries revisions, but the transaction and conflict behavior belongs to application services.
- Publication versions are immutable in the legacy behavior; a page points to its active version. D1 has publication IDs, versions, snapshot/manifest metadata, and a same-page composite pointer reference. Immutability requires an application service contract because SQL triggers are out of scope.
- Cards have stable IDs, unique tokens and serials, lifecycle state, optional page assignment, and assignment history. The candidate has these records and their basic integrity constraints; valid transition rules remain application-owned.
- Legacy batch codes are stable manufacturing export identifiers, unique and non-null, shown in admin, and used in ZIP/CSV filenames. Phase 4 preserves imported codes exactly and preserves export filenames; new target-created batches use the target `BATCH-*` convention.
- Contact download content is derived from published contact values, not drafts. The approved version-1 projection lives only in each publication snapshot.
- Legacy staff identity is provider-authenticated and allowlisted with capabilities. The approved initial capability set matches the legacy role matrix above; business operations require a specific business target.

These facts are sourced from `docs/research/PHASE_1_LEGACY_PARITY_INVENTORY.md` and its cited legacy migrations/tests. They establish parity requirements, not approval of this physical layout.

## Remaining review gates

- Content contract: confirm section kinds, JSON field shapes and size bounds, slug normalization/length, timestamp representation, publication manifest shape, and stable-ID serialization against migration inputs.
- Retention: approve audit and idempotency receipt retention and the archival/export policy for historical records.
- Enforcement boundary: application-service tests must prove rename creates and preserves aliases, publication/card history is append-only, and authorization is enforced. Direct SQL constraints cannot enforce these workflow guarantees without triggers or restricting all writers to a service boundary.
- Recovery: the 4-hour RTO and 24-hour maximum RPO are owner-approved objectives, but neither is operationally proven. A representative rehearsal with explicit start/end boundaries and evidence that backup cadence can meet the RPO is still required.

## Phase 4.5 Owner-Service Schema Contract

Migration `0008_phase4_5_owner_service.sql` is the approved additive Part 2 schema contract after `0007_publication_candidates.sql`. It is local schema work only; applying it to staging or production is not authorized by this record. Do not modify migrations `0001`–`0007` to implement owner service.

The migration adds `owner_identities`, `owner_invitations`, `owner_memberships`, `owner_service_settings`, and `owner_page_grants`. Owner identities are separate from `staff_identities`. Identity provider issuer and subject are unique; verified email normalization and exact invitation matching remain application responsibilities. Invitation rows retain only a SHA-256 token digest and permit one redemption. Owner membership is business-wide and therefore covers future pages. Staff capabilities are explicit by membership, page, and approved capability. `business:staff_manage` is intentionally absent from the staff-grant check and remains owner-only.

`owner_service_settings.enabled` defaults to false and stores the business `grant_revision`. `page_module_assignments` records NexTap-owned stable module assignments, and `page_assignment_revisions` provides a page-wide assignment fence in addition to individual module revisions. New pages without assignment rows expose no owner module or catalog by default. Downgrade retains page drafts and catalog records privately; service authorization blocks writes and publication that exceed the new assignment.

`owner_page_drafts` stores one private JSON overlay and draft revision per page, bounded to 512 KiB. The overlay contains only allowlisted content/order for existing NexTap-defined sections. Reads and candidate generation compose it with current Core-owned page, section, and contact state. Owner writes advance the shared page draft revision atomically so concurrent Core edits conflict. A missing owner-service settings row denies access; missing assignment rows mean no assigned module. `page_schedule_jobs` preserves page timezone, an explicit all-day flag, local times, selected UTC offsets/instants, schedule state and generation. `page_schedule_work` fences transitions by schedule generation and has unique work and operation IDs. Time-zone validation, repeated/nonexistent local-time handling, overlap rules, retry claiming and stale-generation rejection are service responsibilities.

`page_catalogs`, `catalog_categories`, and `catalog_products` are page-scoped. Categories have stable IDs and ordering; `catalog_product_categories` supports products in multiple categories with same-page composite foreign keys. EGP price uses integer minor units. Product visibility and `price_visible` are separate booleans, with price visibility defaulting to true. Options and bilingual status labels are bounded JSON. `page_schedule_offer_products` likewise constrains offer eligibility to products on the same page. The catalog assignment is independent of `has_menu`; the reserved Menu field, page defaults, and existing publication snapshot shape are not changed. The maximum of 100 products per page is service-enforced because this schema does not use triggers or cross-row count constraints.

`owner_publication_intents` binds an existing private `publication_candidates` row to draft, business grant, page assignment, and optional catalog revisions. Activation must check current identity, active membership, service flag, grants, assignments and the captured generation immediately before invoking the existing conditional publication activation path. `page_publications` and `business_pages.published_publication_id` remain the canonical publication registry and active pointer. `owner_catalog_publications` records verified content-hash, byte-length and immutable payload-key metadata against an existing page publication. Multiple publication rows may reference the same content-addressed key when catalog content is unchanged. It does not make an unverified D1 snapshot public.

`owner_operation_receipts` provides actor/operation/idempotency-key uniqueness, request fingerprint conflict detection, stable operation IDs and bounded result JSON. Existing `audit_events` remains the audit store. Mutation state, receipt and redacted audit write together in a D1 transaction; logs use per-attempt request IDs. Application cleanup enforces the approved 90-day audit retention. R2, Pages promotion and cache invalidation remain outside D1 transactions and require reconciliation. SQL still contains no triggers or stored procedures.

The typed service operation inputs, revision preconditions and conflict behavior are specified in [Part 2 Data and Service Contract](../../../docs/specs/NEXTAP_PHASE_4_5_OWNER_SERVICE_EXECUTION_SPEC.md#part-2-data-and-service-contract). The legacy staff and publication readers do not query the new tables, and this migration neither backfills owner identities nor changes old records or pointers. Compatibility must be verified by applying the full chain through `0008` to a local database containing the existing `0007` schema and a previously active publication.

No production schema or data operation is authorized by this record. Any change to an applied migration must be made in a new numbered migration and reviewed before application.

---
Status: proposed; draft execution specification subordinate to the active migration PRD
Owner: abdelrahman-elseht
Supersedes: none
Path globs: ["workers/**", "infra/cloudflare/**", "docs/specs/**"]
Topic tags: migration, cloudflare, d1, admin, data-contract
---

# NexTap Phase 2 Execution Specification

> The [rebuild plan](../REBUILD_EXECUTION_PLAN.md) governs the current work. Use this specification for target behavior and acceptance. Earlier phase sequencing, repository paths, and dated evidence describe the prior implementation.

**Author:** abdelrahman-elseht
**Status:** Draft
**Date:** 2026-11-14

## Overview

This specification defines the bounded execution plan for Phase 2, D1 Migration and Internal Admin Replacement. It remains subordinate to the active migration PRD and describes how the internal NexTap team can operate Core data without Supabase through D1-backed state, application-owned validation and authorization, and verified migration workflows.

Phase 2 owns D1/admin profile data, validation, authorization, drafts, and immutable publication snapshots stored in D1. An authorized `Prepare publication` operation records a private candidate bound to the current business/page revisions; it does not create a verified publication or activate a public page. Phase 3 consumes the candidate, generates the canonical public HTML artifact and media, records their byte lengths and SHA-256 hashes in the manifest, and activates only after verification. JSON in R2 is not a placeholder public artifact. The exact object-key/routing mechanism remains open for Phase 3 and is separate from the artifact-type decision. Phase 4 owns card operations and manufacturing; Phase 5 owns canary and cutover.

## The Problem

The current Supabase-backed Core combines mutable business and page data, editing and publication workflows, authorization, media metadata, and card history. Replacing that system requires preserving its supported business outcomes and access boundaries while migrating authoritative data to D1. A mechanically copied schema or policy set would carry implementation details forward without establishing that records, authorization, and workflows remain correct. Profile features and reporting also need clear phase ownership so admin data contracts can be prepared without pulling public delivery or manufacturing work into Phase 2.

## Goals

- Define an evidence-based inventory and migration contract for the Core records and behavior needed by internal operations, preserving stable business, page, slug, and card identity where required.
- Specify internal administration backed by D1, with application-level validation and authorization, and explicit business scope for business-scoped operations.
- Define Phase 2 data and editing contracts for optional FAQ, service/featured-item, gallery, and manually authored testimonial content, including validation, drafts, and immutable publication snapshots.
- Specify safe media replacement cleanup: an old image may be deleted only after its replacement is verified active, and cleanup must not remove an image still referenced by the active publication.
- Carry forward the owner's request for monthly per-day reports for business owners, with total visits and repeated action counts; leave collection and delivery to Phase 3.
- Establish observable migration, integrity, authorization, recovery, and staging acceptance gates before Phase 2 can be considered complete.

## Non-Goals

- Implementing Phase 2, running migrations or imports, deploying Workers, configuring Access, or changing Cloudflare, Hostinger, DNS, production routes, or production data as part of this specification task.
- Building Phase 3 public profile rendering, media delivery, CDN behavior, performance work, analytics collection, or monthly report delivery.
- Building Phase 4 manufacturing workflows or the separate Menu product.
- Choosing analytics collection/storage mechanics or introducing unique-person tracking in this opening.

## Technical Plan

Phase 2 treats D1 as the canonical mutable Core source. Cloudflare Access admits internal staff to the admin surface; each operation also checks the caller's application capability and explicit business scope. Application services validate requests and own state changes. The phases remain gated in order:

```mermaid
flowchart LR
  P1[Phase 1 prerequisites and exit gates] --> P2[Phase 2 D1, internal admin, profile data migration]
  P2 --> P3[Phase 3 static rendering, media delivery, aggregate collection and report delivery]
  P3 --> P4[Phase 4 broader card manufacturing]
  P4 --> P5[Phase 5 canary and cutover]
```

Imports preserve stable identities and URL/card mappings, and move only approved records in deterministic order. A versioned manifest makes counts, hashes, and references reconcilable; retries are idempotent, while mismatches are quarantined for explicit resolution rather than silently skipped or overwritten.

For interim staging migration, eligible business/page draft data may be imported inactive with no publication pointer. Defer legacy publication rows and media-reference rows until Phase 3 has produced and verified actual HTML/media artifacts. A source publication row or placeholder JSON object does not prove that a public artifact exists; never synthesize `verified_at` or claim artifact/media integrity before verification.

```mermaid
flowchart TD
  A[Approved record allowlist] --> B[Versioned migration manifest]
  B --> C[Deterministic import preserving stable IDs and URL/card identities]
  C --> D[Compare counts, hashes, and references]
  D -->|Match| E[Mark import reconciled]
  D -->|Mismatch or conflict| F[Quarantine and reconcile]
  F --> G[Corrected, idempotent retry]
  G --> D
```

Admin workflows cover business, page, and branch edits; draft revisions and publication snapshots; permanent slug aliases; and migration/reconciliation of card identity, token, serial, current assignment/status, and history. Phase 2 proves that these card records and their old URL destinations reconcile; Phase 4 implements assignment, reassignment, activation/deactivation, inventory filters, batches, and exports. The target Hero contract accepts legacy `coverUrl`/`logoUrl` and adds optional `coverMediaId`/`logoMediaId`; each media ID must belong to the same business. Other target shapes include FAQ records `{id, question, answer}`, testimonials `{id, quote, authorName, context?}` with no rating or verification claim, and service cards `{id, title, description?, imageMediaId?, cta?}`. A CTA is `{label, href}` and permits safe HTTPS, `tel:`, `mailto:`, or same-site paths. Existing service links and gallery items retain their current compatible shape and order. The target publisher validates feature data and copies it unchanged into immutable snapshots. There are no product-defined item-count or text-length caps; the D1 section payload limit (64 KiB) and request-level safety checks still apply. Phase 2 owns these data contracts; Phase 3 owns public rendering and media delivery.

The D1 publication snapshot is immutable source data, not the public delivery artifact. Phase 3 generates canonical HTML and media from it and verifies the objects and manifest before activation. Phase 2 staging imports may omit legacy publication and media-reference rows under the interim migration rule above; they must not represent those deferred rows as verified active artifacts. For publication lifecycle behavior after artifacts exist, a failed validation, write, or verification leaves the prior active version in place. Only after replacement activation, cleanup idempotently deletes the replaced object, its derivatives, and obsolete metadata when no active publication references them, then verifies the objects are gone. Cleanup also removes copies of those image bytes from retained backup generations; publication history may retain metadata and references, but not the replaced bytes. Replaced media is not retained for backup or rollback. A rollback to a historical snapshot whose image was deleted preserves the page content and actions, omits the unavailable image, and prompts the admin to request a replacement.

```mermaid
flowchart TD
  A[Edit draft] --> J{Draft valid?}
  J -->|No| X[Keep prior version active; reconcile failure]
  J -->|Yes| B[Persist immutable JSON snapshot in D1: Phase 2]
  B --> C[Phase 3 renders HTML and manifest; generates media artifacts in R2]
  C --> D{HTML, manifest, and media verified?}
  D -->|No| X
  D -->|Yes| E[Activate new publication]
  E --> F{Old media referenced by active publication?}
  F -->|Yes| G[Keep referenced media]
  F -->|No| H[Delete replaced image and derivatives]
  E -. rollback to older snapshot .-> I[Deleted image may require business re-upload]
```

The owner-requested reporting audience is business owners, not self-service profile administration. Reports cover daily total visits and WhatsApp, phone, and directions action breakdowns, count repeats, and compare months; no unique-person identifiers or metrics are collected. Collection and monthly delivery belong to Phase 3; see its open design decision below.

```mermaid
flowchart LR
  A[Profile visits: count all] --> C[Per-business daily aggregate]
  B[WhatsApp, phone, directions clicks: count repeats] --> C
  C --> D[Monthly per-business report]
  E[Collection and storage design: Phase 3] -. determines implementation .-> C
  F[No unique-person tracking] -. constraint .-> C
```

Validate in stages with synthetic/dev imports, isolated staging workflows, reconciliation evidence, authorization-denial tests, object-integrity checks, and a successful restore against approved recovery targets. Phase 1 exit remains a prerequisite for dependent Phase 2 implementation. This plan authorizes no production execution.

## Alternatives Considered

| Decision | Alternative and consequence | Direction and authority |
| --- | --- | --- |
| Data and workflow migration | Mechanically clone legacy schema, RPCs, and RLS; this preserves implementation shape without proving domain parity. | Follow domain outcomes in D1 and application services. This matches the PRD, which treats legacy behavior as evidence rather than a schema to copy. |
| Admin authorization | Use Access admission alone; this would not enforce operation capability or business scope. | Combine Access with server-side capability and explicit business-scope checks, as required by the PRD. |
| Reporting | Track unique visitors, or count total visits and actions including repeats. | Owner chose total views and repeated action counts without visitor identifiers. The PRD records this contract; Phase 3 still selects and verifies the collection and report-delivery design. |
| Replaced media | Retain old images to support rollback, or delete after the replacement publication is verified active. | Owner chose deletion after verified activation when no active publication references the image. The PRD and recovery contract record that policy; rollback omits the deleted image and prompts the admin to request a replacement. |

## Phase 2 Execution and Verification

### Gate Order

The owner has confirmed Phase 1 is closed. Phase 2 proceeds against isolated development/staging resources. On 2026-11-17, the owner directed starting Phase 3 Step 2; this changes Phase 2 entry criteria by waiving every remaining Phase 2 gate that lacks full evidence, for Phase 3 entry only. These are criteria waivers, not tests passed or evidence that the waived behavior works. The dated [staging evidence](../research/PHASE_2_STAGING_ADMIN_CARD_VERIFICATION_20261115.md) remains unchanged and records its exact evidence limits. Phase 0 is closed; Android and dedicated synthetic-card evidence were waived, remain unrun/unverified rather than passed, and do not block Phase 2 or reopen Phase 1.

The following scoped evidence is passed: Phase 2 R2 privacy/metadata integrity; synthetic import and card parity for the documented fixtures; and D1 restore for the pinned recovery point. For Phase 3 entry, the owner waives the remaining broader import parity, full authorization/audit/capability/cross-tenant/stale-revision/idempotency matrix, representative restore coverage beyond the pinned fixture, broad card parity beyond the synthetic fixture, public URL boundary where not fully evidenced, the isolated staging-admin journey, and measured RTO 4h/RPO 24h attainment. None of these waivers establishes a pass. This criteria change closes Phase 2 for Phase 3 entry only; it does not claim the gaps were tested or passed, and it does not waive Phase 3 staging acceptance requirements.

### Work Sequence

1. Inventory legacy business outcomes and authorization behavior; use the [legacy parity inventory](../research/PHASE_1_LEGACY_PARITY_INVENTORY.md) and current behavior as evidence rather than copying every schema object or policy.
2. Approve an allowlisted, versioned source-to-target mapping and manifest, including stable IDs, URL/slug/QR identities, aliases, card identities, dependency order, and expected record/object counts and hashes.
3. Inventory existing R2 objects and verify hashes where they are eligible for import. Import approved D1 records in dependency order; for interim staging, eligible business/page drafts may remain inactive without a publication pointer, and legacy publication/media-reference rows are deferred until Phase 3 produces and verifies real artifacts. Reconcile SHA-256 checksums, counts, and references for imported records and objects; retries are idempotent. Divergent IDs or payloads are quarantined for explicit reconciliation; never silently skip or overwrite them or fabricate `verified_at`.
4. Migrate admin and application-service workflows in isolated staging, then rerun reconciliation and a representative restore before declaring the Phase 2 exit evidence complete.

### Admin and Data Contracts

Cloudflare Access controls admission and every server operation additionally checks capability and, for business-scoped work, an explicit business ID. The compact global staff capability mapping is:

| Capability | Allowed operations |
| --- | --- |
| Admin | read, edit, media, publish, inventory, export, delete |
| Publisher | read, edit, media, publish |
| Editor | read, edit, media |
| Inventory | read, inventory, export |
| Auditor | read |

Unknown or ungranted capabilities are denied; an entity outside the explicitly supplied business scope is denied as a mismatch. Business/page/branch edits validate before commit. Draft updates require the expected revision. Preview validates a private draft without writes. `Prepare publication` requires `publish`, a valid draft, and matching expected business/page revisions; it writes an immutable private candidate snapshot, an idempotency receipt, and an audit event. Candidate status is `pending_artifacts`. It never inserts `page_publications` or `publication_media`, writes R2, changes `is_active`, changes `published_publication_id`, or records artifact verification. A stale candidate remains historical after later draft edits. Phase 3 owns artifact/media generation, verification, actual publication creation, and activation; failures there preserve the previous active publication. A slug rename reserves the new canonical slug and permanently aliases the old one. Phase 2 imports and reconciles card identity, token, serial, current assignment/status, and history; Phase 4 implements assignment/reassignment, activation/deactivation, inventory filters, batches, and exports.

Phase 2 defines validation, authorization, ordering, draft, and snapshot data contracts for optional FAQ, service cards, galleries, and manually authored testimonials. The owner chose no product-defined item-count or content-length caps; required platform, security, and schema payload validation still applies. Public rendering remains Phase 3. Uploads remain private until validated and associated with a draft; after replacement activation, cleanup idempotently deletes the old object, derivatives, and obsolete metadata, verifies object removal, and preserves active references. Replaced media is not retained for backup/rollback. If rollback selects a snapshot referencing deleted media, profile content and actions remain usable, the unavailable image is omitted, and the admin is prompted to request a replacement from the business if needed.

For Phase 2 pending uploads, use a dedicated private R2 bucket bound to the admin Worker as `NEXTAP_PRIVATE_MEDIA`; leave `NEXTAP_PUBLIC_MEDIA` unchanged and do not enable an `r2.dev` URL or custom domain. The upload endpoint is admin-only and separate from public profile delivery, so it adds no profile request, tracking script, analytics call, or per-view Worker work. The Worker owns upload authorization, validation, and rate-limit behavior. D1 stores media metadata and audit records only, never image bytes, business logic, or rate-limit state. This does not change `slug_registry`, the public route, or permanent legacy direct-URL aliases.

The staging configuration declares `NEXTAP_UPLOAD_LIMITER` for a candidate limit of three uploads per 60 seconds per environment, verified staff subject, and business. Cloudflare's Workers RateLimit binding is approximate per location; this is a staging validation candidate, not a globally exact counter or an approved production quota, and it does not cap the total number of images a business may store. The separate 20-per-hour value in the Phase 1 operations note remains an unimplemented candidate. If a D1 metadata write fails after an R2 write, the Worker retries object deletion once; if cleanup still fails it returns an error and logs the random asset ID for reconciliation. The Phase 2 media gate remains open until a staging upload/privacy check and metadata reconciliation are recorded. Phase 3 remains responsible for full image decoding and public media generation.

Phase 2 records the reporting goal only. Phase 3 owns collection and report delivery; no provider or storage mechanism is selected here.

### Phase 3 Analytics Architecture Evaluation

The research note proposes a staging candidate, not a selected design: use Cloudflare GraphQL request aggregates for profile views, a click-only non-blocking Worker endpoint to write coarse action points to Workers Analytics Engine (AE), and a scheduled Worker to idempotently roll up daily business/action totals into D1 for monthly business-owner reports. Compare this with the alternatives below; provider and collection choices remain open.

This candidate preserves static warm `/b/{slug}` delivery with no Worker, tracking script, or analytics request on profile view. A click beacon is best effort and must never block rendering or navigation; actual browser delivery requires staging tests. It must count repeats, use no visitor identifiers, avoid a synchronous D1 write per view, and support action breakdowns and month-to-month comparisons. For view aggregates, filter exact profile host/path/status and request source or bot class, then map canonical and alias slugs through the business/slug mapping. Whether GraphQL exposes the needed dimension, retention, sampling, and bot/request-source filter combination on NexTap's account is unverified.

| Approach | Trade-off |
| --- | --- |
| GraphQL aggregates + click-only AE + scheduled D1 totals (research candidate) | Fits static views and avoids per-view application work; GraphQL dimensions/retention and bot-filter combination, AE account entitlement/cost, and click-beacon delivery need staging verification. Cloudflare currently says AE is not billed; published rates are estimates for future billing. |
| Logpush HTTP requests | Provides more request detail for path/status/source filtering, but adds a raw log pipeline and processing. 25 GB/month of log payload is included, then $0.03/GB; destination and processing costs are extra. Batches are delayed, Logpush cannot backfill gaps, and it does not itself store/search logs. |

See [Cloudflare profile analytics options](../research/CLOUDFLARE_PROFILE_ANALYTICS_OPTIONS_20261114.md) for assumptions and source links. No account entitlement, price, GraphQL dimension, retention window, filter combination, or browser delivery rate is treated as verified here.

### Acceptance Evidence

| Area | Observable pass condition | Evidence |
| --- | --- | --- |
| Import parity | **Pass, scoped:** corrected synthetic staging package reconciles for the documented fixture. **Waived for Phase 3 entry:** broader migration dataset parity. | The [dated staging evidence](../research/PHASE_2_STAGING_ADMIN_CARD_VERIFICATION_20261115.md) documents fixture scope; no broader parity is claimed. |
| Admin journeys | **Passed for the documented synthetic journey only.** After the earlier Phase 3-entry waiver, the owner explicitly authorized the isolated staging-admin journey on 2026-11-19. Access admission, synthetic business/page read, read-only draft preview, private candidate preparation, and candidate persistence after reload passed. The journey ended at `pending_artifacts`; it did not activate a page or claim verified output. | The dated [staging verification](../research/PHASE_2_STAGING_ADMIN_CARD_VERIFICATION_20261115.md#2026-11-19-authorized-synthetic-admin-journey) records the candidate and fixture. This does not pass the full staging authorization matrix, stale-revision conflict, idempotent replay/receipt stability, or slug-rename behavior. |
| Authorization and audit | **Waived for Phase 3 entry:** full authorization, audit, capability, cross-tenant, stale-revision, and idempotency matrix beyond documented evidence. This is not a pass. | Dated staging evidence describes partial coverage and unverified cases; Phase 3 staging must verify the contracts it depends on. |
| Phase 2 R2 privacy and metadata integrity | **Pass.** Pending uploads remain inaccessible through public media delivery; the application-schema allowlist, private upload metadata, D1 references, and failed-write cleanup are evidenced within the documented scope. This does not cover Phase 3 public artifact/media lifecycle. | [Dated staging evidence](../research/PHASE_2_STAGING_ADMIN_CARD_VERIFICATION_20261115.md#remaining-gates) |
| Card migration parity | **Pass, scoped:** identities, tokens, serials, assignment/status, and history reconcile for the documented synthetic fixture. **Waived for Phase 3 entry:** broader card parity. Assignment lifecycle tests belong to Phase 4. | Dated import/reconciliation evidence; no broader parity is claimed. |
| Phase 2 D1 recovery | **Pass, scoped:** restore succeeded for the pinned recovery point. **Waived for Phase 3 entry:** representative restore coverage beyond that fixture and measured RTO 4h/RPO 24h attainment. Neither waiver is evidence of coverage or target attainment. | Pinned restore artifact and [dated staging evidence](../research/PHASE_2_STAGING_ADMIN_CARD_VERIFICATION_20261115.md#remaining-gates) |
| Public URL boundary | **Waived for Phase 3 entry where not fully evidenced.** Partial edge observations do not prove existing profile URLs remain reserved or exclude all public dynamic-delivery dependencies. | Dated staging evidence records the partial observations; this is not a pass. |
| Phase 3 artifact and media integrity | Generated HTML and media are hash-verified before activation; cleanup removes replaced image bytes from source and retained backup generations only after activation and when no active publication references them; failed verification preserves the prior active version; rollback handles approved missing historical media by omitting the unavailable image while preserving content and actions. | Phase 3 object-integrity/privacy tests, activation and cleanup evidence, media-aware rollback artifact |
| Phase 3 recovery | Recovery verifies active artifact/media hashes and handles approved missing historical media after replacement-media deletion. | Phase 3 restore artifact with media-deletion fixture and recovered artifact/media checks |
| Phase 3 static delivery and performance | Static/CDN hot-path behavior and performance meet the Phase 3 gate. | Phase 3 CDN/Worker performance report |
| Phase 3 analytics and reporting | Analytics collection and monthly report delivery meet the Phase 3 gate. | Phase 3 analytics and report-delivery evidence |

Phase 2 exit does not require active publications or public artifacts. The owner-directed waivers close Phase 2 only for entry to Phase 3 Step 2 and do not convert missing evidence into passes. Phase 3 staging must independently verify the Phase 3 contracts, including artifact/media integrity, recovery, static delivery/performance, and analytics/reporting. These remain Phase 3 gates, not Phase 2 exit requirements.

### Phase Dependencies

| Phase | Boundary and gate |
| --- | --- |
| Phase 1 | Prerequisites above must close before dependent implementation. See [Phase 1 execution spec](NEXTAP_PHASE_1_EXECUTION_SPEC.md). |
| Phase 2 | D1 migration, internal admin authorization and workflows, profile feature data contracts, snapshots, reconciliation, and restore evidence. |
| Phase 3 | Static rendering, public media delivery and performance, aggregate event collection, and monthly report delivery. See the [migration PRD](NEXTAP_LANDING_DELIVERY_AND_SUPABASE_EXIT_PRD.md). |
| Phase 4 | Broader card manufacturing, batches, and exports. |
| Phase 5 | Canary, cutover, and rollback execution. |

The active PRD now records aggregate-only reporting and the approved replaced-media deletion/rollback behavior. This spec authorizes no production data, configuration, DNS, routing, or cutover changes.

## Open Decisions Before Implementation

- **Phase 3 analytics staging verification:** Test GraphQL dimensions, retention, filters, and view accuracy; AE account entitlement and cost; click-beacon delivery and repeated-event behavior; and daily idempotent rollups against the static/no-Worker, non-blocking, and no-synchronous-D1-per-view constraints. Keep the provider and collection candidate unselected until this evidence exists.

# Owner-Selected GA4 Tracking and Selective Catalog Publication

* **Author:** abdelrahman-elseht (from the active migration PRD owner field)
* **Status:** Analytics part superseded on 2026-12-13: GA4 was dropped and replaced by NexTap's own tap counter (Phase 3 task 5, `workers/phase1-foundation/src/domain/taps.ts`, [execution plan](../REBUILD_EXECUTION_PLAN.md) "Analytics"). The selective catalog publication part still applies. Kept as history.
* **Date:** 2026-12-02

> **Superseded (analytics):** read every GA4 section below as history. The current design: a guest page that tracks buttons sends one tap summary per visit to the staff Worker, which writes it to Workers Analytics Engine; an hourly cron writes daily totals to D1 (`page_tap_days`), and the owner report reads only D1. Since 2026-12-15 the counter is loaded only on tier 3 and 4 pages and counts every button and item there (tier plan, plan task 11).

## Overview

This design updates two related owner-service behaviors. Business owners can choose which supported profile actions and catalog items to track in GA4. The public page batches the visitor's tracked interactions into one session-summary event, sent directly to GA4 without sending each click through a NexTap Worker. Catalog edits publish only the changed catalog output and the minimum publication metadata needed to make that version current; unchanged profile HTML, media, shared assets, and other business pages remain reusable.

The selected analytics shape reduces event volume compared with sending a separate event for each action or product. It does not guarantee that every GA4 reporting path is free or that GA4's standard reports will present arbitrary per-item summaries without additional configuration. Those reporting and limit claims must be verified before they are promised to owners.

## The Problem

The current target contracts route WhatsApp, phone, and directions clicks through a same-origin Worker, where each accepted action increments a D1 daily aggregate merged across the main profile and branches. They exclude catalog analytics and do not provide an owner-controlled list of trackable items. This conflicts with the selected direction: GA4 Direct, branch-specific tracking selections and reports, and no Worker invocation for each visitor click.

The current publication contract already treats catalog data as a separately cacheable static payload and allows unchanged app assets and media to be reused. The update should make that behavior explicit and verify that a catalog-only change—such as changing a price or adding hot chocolate—does not rebuild or republish unchanged profile HTML, media, shared assets, or unrelated business pages. Any changed catalog artifact and the minimum version/reference metadata required to expose it must still become visible within the existing freshness target.

The design must preserve the distinction between event count and data carried by an event. One summary event can contain counts for multiple tracked actions and item IDs, but that does not itself prove that GA4's standard reports can show every chosen item cleanly. It also does not remove GA4's property, reporting, retention, or export limits. At the assumed upper traffic case of 700 businesses with 700 visits per business per day, one summary per visit could reach 490,000 summary events per day if every visit produces a tracked interaction, before GA4 automatic events. This is below the documented 1-million-events-per-day GA4 Standard BigQuery export limit only as a rough upper-bound comparison; it is not a guarantee, because automatic events also count and actual tracking participation is unknown.

## Goals

* Let owners select tracked profile actions and catalog items independently for each branch profile, without creating one GA4 event per click or per item.
* Send at most one best-effort GA4 session-summary event for a visitor's tracked interactions, directly from the browser, without a NexTap Worker or D1 write for each click.
* Keep individual visitor identity and per-visitor records out of NexTap storage; aggregate tracked counts by business, branch, action/item, and reporting period in GA4.
* Show branch-level per-item and per-action reports, with an optional business-wide rollup, and document where GA4 configuration or a separate reporting/export path is required.
* Limit tracked entities separately for each branch profile according to its plan tier: T1 = 3, T2 = 10, T3 = 25, and T4 = 80. Within a profile, the limit combines supported actions and catalog products.
* Keep tracking asynchronous and outside the critical profile-render path so it does not delay content, navigation, or the catalog.
* For catalog-only edits, publish the changed catalog artifact and only the necessary activation/reference metadata; reuse byte-identical profile HTML, media, shared assets, and unaffected business pages.
* Preserve the current publication integrity, rollback, cache freshness, and static/CDN delivery requirements while proving that stale catalog versions are not served beyond the approved freshness window.
* Measure event volume, GA4 report usability, catalog publication outputs, cache behavior, and Worker invocations in local and isolated staging acceptance before enabling the updated behavior for real owners.

## Critical User Journeys

### Owner configures tracking for one branch

* **Given**: An owner is authorized for a business with a main profile and one or more branch profiles, and each profile has an assigned plan tier.
* **When**: The owner selects actions and catalog products while viewing one branch's settings.
* **Then**: The service validates that branch's business/page scope, enforces only that branch's T1–T4 cap, saves the ordered selection, and leaves sibling branch settings unchanged. The UI shows the selected count and cap for the branch currently being edited.

### Customer uses tracked actions and products

* **Given**: A published branch profile contains enabled tracking choices and the visitor grants any required analytics consent.
* **When**: The visitor clicks tracked actions or selects tracked products and leaves the profile.
* **Then**: The browser accumulates counts for that profile and sends at most one best-effort summary directly to GA4. No customer click invokes a NexTap Worker or D1 write. The report can attribute the aggregate to the correct branch without identifying the visitor in NexTap data.

### Owner publishes a catalog-only edit

* **Given**: A branch has a published profile and catalog.
* **When**: The owner changes a price, adds a product, or changes the branch's tracked product selections and publishes.
* **Then**: The publisher writes and verifies the branch's new immutable catalog payload, updates its page-ID reference, and reuses unchanged profile HTML, media, shared assets, and sibling branch artifacts. A new or reloaded catalog session sees the current payload within five minutes; an already-open session may keep its loaded version. Rollback can restore a previously verified catalog payload and tracking set.

### Owner reads branch and business reports

* **Given**: An owner is authorized for a business with multiple branch profiles.
* **When**: The owner opens one branch's report or requests a business rollup.
* **Then**: The service returns only the requested branch's aggregate or sums authorized branch results. It identifies the analytics source, freshness, and pre-cutover historical boundary; it denies cross-business and cross-branch access.

## Owner-Approved Contract Changes

The following older target contracts are superseded for this feature by the decisions recorded in this design:

* The Phase 4.5 spec currently says the profile sends `{path, action}` to `POST /api/analytics/action` and that the Worker increments a business/day D1 aggregate. The owner selected GA4 Direct with one branch-attributed session summary and no Worker per customer click.
* The same spec says main-page and branch actions merge and that catalog events are not added. The owner clarified that every branch has its own tracking choices and approved tracking selected catalog items. New reports are branch-scoped, with an optional business rollup; historical D1 totals remain business-only because they cannot be split retroactively.
* The owner selected per-branch caps of 3, 10, 25, and 80 for tiers T1–T4 and rejected Zaraz and per-click GA4 events.

These changes require the PRD and Phase 4.5 specification to be amended before implementation. Cloudflare Web Analytics remains the selected source for profile views unless a separate decision changes it.

## Non-Goals

* Sending every click or product selection through a NexTap Worker, D1, Zaraz, or another server-side collector.
* Tracking every page visit as an owner-selectable custom event; profile views remain governed by the existing view-analytics decision until explicitly changed.
* Collecting unique visitor identity, raw referrers, contact details, or individual browsing histories in NexTap systems.
* Guaranteeing that BigQuery, custom GA4 reporting, or any other reporting/export service is free at every traffic level.
* Republishing the whole site or invalidating unchanged media and profile artifacts for a catalog-only edit.
* Changing production DNS, deploying to production, or routing customer traffic as part of this design update.

## Recommended Resolutions

These are the recommended design answers to the questions raised during brainstorming. They remain subject to the section approval gates and staging evidence below; GA4 account behavior, privacy obligations, and Cloudflare publication behavior must not be represented as verified before those checks pass.

* **Event payload:** Keep one custom `profile_session_summary` event per active branch-profile session. Accumulate counts locally, keyed by stable action keys and catalog product IDs. Include the stable branch/page ID so reports can distinguish branches; send action totals as a small fixed set of numeric parameters and product totals as an `items` array of stable product IDs and quantities, bounded by that profile's tier cap. Do not create one parameter name per product: GA4 event parameters are limited, while one profile may allow up to 80 tracked entities. Do not include names, prices, contact data, raw URLs, referrers, or a NexTap visitor identifier. Use no per-click Worker request. Because custom-event `items` behavior may not appear as expected in GA4 standard item reports, treat per-item report usability as an acceptance test, not an assumed property.
* **Reporting:** Build owner reports from GA4 aggregate queries grouped by business, branch/page, and day, with action or product ID as the metric dimension. Keep opaque business, branch/page, and product IDs stable and register only the minimum report dimensions. First test the GA4 Data API for the required custom-event, item, date, branch, and business filters without BigQuery. Business totals may be derived by summing branch results. BigQuery is an optional reporting fallback only if that test fails and the owner explicitly accepts its export, retention, query-cost, and event-volume constraints. Do not promise visitor-level reporting. GA4 can process pseudonymous browser/session identifiers even when NexTap sends no user ID; disable Google Signals and advertising personalization for this property, do not set `user_id`, minimize retained dimensions, and complete consent/privacy review before release.
* **Consent and delivery:** Use the site's consent mechanism if one exists and send no analytics event until the applicable analytics consent is granted. If no consent mechanism exists, keep GA4 tracking disabled until the product owner establishes the required consent behavior and privacy notice. Count tracking as best effort: keep a small in-memory session queue, flush it on `visibilitychange`/`pagehide` with `navigator.sendBeacon` (or GA4's supported browser transport), and never delay rendering or the user's link navigation. Do not promise delivery for offline sessions or abrupt process termination. Deduplicate a flush within the page lifecycle; do not add a durable visitor-keyed queue.
* **Traffic and cost:** Assume GA4 Standard itself has no per-event fee, but do not call the full reporting stack unconditionally free. Size traffic from measured eligible sessions and events, include GA4 automatic events, and monitor the GA4 property and Data API quotas. Under the stated stress case of 700 businesses × 700 daily visits, one summary for every visit is 490,000 custom events/day before automatic events. The 1-million-events/day BigQuery export limit is an export threshold, not a GA4 event overage price; it leaves uncertain headroom and must not be used as the operating target. Avoid BigQuery in the default design unless the Data API cannot meet reporting needs.
* **Catalog publication:** Keep each branch profile's catalog as a versioned, content-addressed artifact. A catalog edit creates and verifies only that branch's new catalog object and the minimum reference update needed to activate it. Reuse unchanged profile HTML, media, shared assets, and other branch pages. If that profile's selected tracking set changes, update only its owning artifact/configuration and activate the required reference under the existing publication rules. Preserve the prior branch catalog reference for rollback. Verify that a new or reloaded session receives the new version within the existing five-minute publication freshness target; an open tab may continue using its already-loaded catalog.

## Technical Plan (Architecture)

### Current Baseline

The code currently records each WhatsApp, phone, or directions click through `POST /api/analytics/action` and increments a D1 daily aggregate in `workers/phase1-foundation/src/domain/analytics.ts`. The public renderer marks supported links for that collector. The owner-service specification also selects Cloudflare Web Analytics for profile views and explicitly excludes catalog events. These contracts must be amended together; changing only the renderer would leave the Worker route, D1 report contract, owner report, and tests inconsistent.

Plan entitlements currently live in `workers/phase1-foundation/src/domain/entitlements.ts`, with T1–T4 and page-image limits of 35, 65 (85 until the 2026-12-14 tier plan), 135, and unlimited. Catalog product count is currently capped at 100, independently of plan tier. The new analytics selection cap is a separate entitlement: 3, 10, 25, and 80 tracked entities. It must not change catalog capacity or image limits.

Catalog drafts and published catalog snapshots are handled in `workers/phase1-foundation/src/domain/catalog.ts`. Page publication currently renders HTML, writes a catalog JSON artifact and media, and activates a new page publication through `workers/phase1-foundation/src/domain/publication.ts`. This means the existing combined publish path does extra generation/work on a catalog-only edit. The design separates catalog artifact generation/activation from profile rendering while retaining the current immutable hash, manifest integrity, concurrency, retention, and rollback rules.

### Components and Data Flow

```text
Owner settings UI
  | save selected action keys + catalog product IDs for a page/branch
  v
Owner API / domain service -----------------> D1 tracking configuration
  | validates page/business ownership, revisions, and per-page T1–T4 cap
  v
Publish coordinator
  | profile-action settings -> profile publication/config artifact when changed
  | product tracking settings + catalog edits -> new catalog artifact only
  | verify hashes, retain prior references, activate with CAS/idempotency
  v
Static profile HTML + catalog artifact + small activation reference
  | customer clicks tracked action / product
  v
Browser session accumulator (memory only; no per-click request)
  | one best-effort summary on pagehide/visibility change, if consent allows
  v
GA4 Direct
  | owner report request, grouped by business/page-branch/day/action or item ID
  v
Owner analytics report UI
```

The warm profile and catalog reads remain static/CDN requests. They do not invoke the NexTap Worker or D1. A customer interaction updates only the in-memory accumulator. The browser sends no event until a flush point and makes at most one summary submission per active profile/branch session. The event contains the stable business ID and page ID, selected action counts, selected product IDs/counts, and the minimum time/session grouping GA4 needs; no NexTap user ID, raw referrer, contact content, or client-supplied identity is included. The report API resolves the page ID to its current business/page relationship and display name from D1; branch names are not sent in analytics events. Analytics does not control or delay the original phone, WhatsApp, directions, or catalog interaction.

### Owner Selection and Entitlement Enforcement

Persist one versioned selection per page/branch profile. Both action keys and product IDs are scoped to that page; selection entries use stable action enums and product IDs, never labels or display names. The server is authoritative: on save and publication it verifies that the page belongs to the authorized business, action keys are supported, product IDs belong to that page and are eligible for tracking, selection IDs are unique, and the combined count does not exceed that page's plan entitlement. The UI reflects the same limit but does not enforce it alone.

The per-profile counts are T1 = 3, T2 = 10, T3 = 25, and T4 = 80. A product appearing in multiple categories counts once by stable product ID. Hidden or deleted products are not emitted; their selections become inactive and can be restored if the same stable product is made visible again. When a plan downgrade makes a branch's existing selection exceed its cap, keep that branch's saved choices for recovery and display an overflow warning, but publish only the first N enabled entries under a deterministic ordering rule. Ask the owner to resolve that branch's overflow before subsequent selection changes; do not silently erase configuration. The ordering rule must be explicit and tested (recommend preserve the user's selection order, with stable IDs breaking ties).

### GA4 Event and Report Contract

The renderer includes a small, feature-scoped tracker only when analytics is enabled and the published tracking configuration is non-empty. It accumulates counts in memory by selected action and stable product ID. Use a single custom summary event with a fixed action-count shape and a bounded `items` list for products. Do not encode each product as a new GA4 event parameter name. At T4, at most 80 distinct selected entities can be represented, and only entities with at least one click need to be included. A size guard caps the serialized event; if exceeded, omit low-priority optional fields or mark the summary unsent and record only aggregate diagnostics, never split it into per-click events.

Define one catalog count as a deliberate tap on the product's primary selectable surface (open product details, or add-to-cart when no detail surface exists). Do not count list impressions, scrolls, or the same tap again as a second action. This keeps owner reports interpretable and prevents one interaction from incrementing multiple product metrics.

Use one NexTap-controlled GA4 property for the portfolio and publish its measurement identifier as public client configuration; owners select actions/items but do not provide or manage GA4 credentials. Keep the Data API credential server-side in the owner-service secret store. Respect consent state before initialization and before sending. Configure the property to disable Google Signals and advertising personalization unless separately approved. Never set GA4 `user_id` or send personally identifying values. Since GA4 may still assign its own pseudonymous browser/session identifiers, document this residual behavior and complete the product's consent/privacy review before release.

Provide reports through GA4 aggregate reporting with business, page/branch, and day dimensions plus action or item ID. First verify the GA4 Data API against the real property, including the number of businesses, total branch/page IDs, and item-level query. GA4 standard reporting cardinality may group high-cardinality values into an “(other)” row; the Data API result must be compared with a controlled fixture and documented account limits. Keep Google credentials and GA4 Data API calls behind a narrowly scoped server endpoint used only when an authorized owner opens or refreshes a report; enforce authorization for the requested business and page, and filter results server-side to that page. An optional business rollup is calculated by summing its authorized page results. Cache completed day-level report results for a short bounded interval so page refreshes do not repeat identical GA4 queries. These report reads consume Worker/API invocations, but customer clicks do not; quantify this lower-frequency owner-report traffic separately from analytics event volume. Never expose a shared GA4 property credential or cross-business/page result to the browser. BigQuery remains an explicit optional fallback if the required item report cannot be produced. It is not the default because its Standard export has a 1-million-event/day limit and storage/query costs are separate. The report must show unavailable/partial status rather than plausible zeroes whenever the source cannot return a complete branch/day result.

### Selective Catalog Publication and Cache Behavior

Keep catalog data immutable and content-addressed. A catalog-only mutation creates a new catalog snapshot and artifact, verifies the bytes/hash, then updates the minimum catalog activation reference. The profile HTML, media derivatives, shared JS/CSS, and other page publications are reused by hash and are not regenerated or uploaded merely because a price or product changed. Owner tracking configuration for product IDs is versioned with the catalog so the data and the set of trackable products cannot disagree. Action tracking configuration is versioned with the profile settings artifact.

Use `/catalogs/{pageId}/current.json` as the stable public reference with `Cache-Control: public, max-age=60, s-maxage=86400` (the CDN keeps it a day, so every write of the reference purges its URL; changed 2026-12-16), and store each branch catalog payload at an immutable content-hashed path. The page ID keeps references stable across canonical slug changes and historical aliases. Publication writes and verifies the payload first, then activates its reference in D1 and writes the small reference object through the direct public-output/R2 path; reconcile the D1/reference gap if the object update fails. The profile fetches its page-ID reference only when the customer opens the catalog, then fetches the immutable payload and reuses it for the rest of the page session. Neither public read may pass through a Worker. Do not run a whole Pages deployment for a catalog-only edit. Prove that the chosen R2/custom-domain delivery respects the five-minute freshness limit; if it does not, stop and return measured platform evidence rather than silently changing the contract.

Preserve the five-minute normal publication visibility target. Existing open tabs may continue to use an already-loaded catalog. On failure before reference activation, the old reference remains live. If object upload succeeds but activation fails, retain/reconcile the unreferenced immutable object without exposing it. Rollback advances the reference to a previously verified catalog object. Catalog tracking configuration and item list must activate together so clicks cannot be attributed to stale or deleted products.

### Failure and Compatibility Rules

* A GA4 outage, consent denial, blocked script, offline browser, or dropped pagehide beacon never blocks profile or catalog use. Counts are best effort; reports disclose that they are not guaranteed delivery counts.
* The public page stays usable when GA4 is unavailable or disabled. Do not add a Worker fallback for click events.
* Invalid or over-limit selection saves fail before mutation with a clear validation error. Stale owner edits fail with the existing revision-conflict behavior.
* A failed catalog object write or integrity check leaves the prior catalog reference active. A stale concurrent publish cannot replace a newer active reference.
* Rollback restores both catalog content and its selected-product tracking set. Retention cleanup may remove an old catalog object only after no retained publication or active reference needs it.
* Remove or retire the action collector route and its D1 daily-click writes only after all call sites, report consumers, tests, and migration contracts have moved to GA4 Direct. The profile-view source remains Cloudflare Web Analytics unless separately approved.

### Required Evidence Before Release

In isolated staging, exercise T1/T2/T3/T4 selection boundaries independently on multiple branch profiles, including duplicate IDs, unsupported actions, deleted/hidden products, cross-business/page IDs, and one branch downgrade while another remains unchanged. Use a GA4 test property to verify one summary for many clicks on each branch, action and item counts, page-ID attribution, event payload at T4, consent denial, blocked transport, and navigation responsiveness. Compare owner reports with known synthetic totals across the actual projected number of business and branch/page IDs and representative product IDs; record Data API quotas, cardinality behavior, data delay, and retention. Test branch isolation, optional business rollups, and that an owner cannot read another business or branch's values. Measure Worker/API requests for realistic report refresh behavior separately from zero click-triggered Worker calls. Measure emitted events/day including automatic events under both 700 business × 700 visits/business and visits-per-branch scenarios; establish alert thresholds before enabling optional BigQuery export.

For catalog publication, change only a price, then add a product, then change tracking selection. For each, compare HTML, media, CSS/JS, unrelated page artifact hashes before and after; prove only the intended catalog payload/reference changes, old open session behavior, new-session freshness, rollback, failed-write safety, and no public Worker/D1 invocation. Verify deployment/API operation and any purge cost against the account's actual Cloudflare plan. Do not infer cache freshness or a CDN hit from a browser cache result.

## Alternatives Considered

### Send each click through a NexTap Worker and aggregate in D1

* **Pros**: NexTap controls validation, aggregation, retention, and owner-report authorization. It avoids sending custom click events directly from the browser to Google.
* **Cons**: Every tracked customer click invokes a Worker. At the traffic levels under discussion, this adds avoidable Worker usage and retains a NexTap collection path that the owner wants to remove. It also means catalog-item analytics need new event contracts and data handling.
* **Reason for Rejection**: Rejected by author: the author explicitly wants to avoid routing every customer click through Workers because frequent click collection could consume the available Worker quota.

### Send one GA4 event per click or item interaction (Option B)

* **Pros**: Each interaction is a separate event and can be easier to inspect as an individual GA4 event. It avoids the client-side counting logic needed to combine actions during a session.
* **Cons**: Event volume grows with every click, so the 700-business × 700-visits/day scenario can produce more custom events than one-summary-per-session. More events do not guarantee a free BigQuery export or solve high-cardinality business/item reporting.
* **Reason for Rejection**: Rejected by author in favor of Option A, the combined session summary. The recorded choice favors fewer events while still carrying action and item counts; the cost is more demanding GA4 report validation.

### Route GA4 Direct collection through Zaraz

* **Pros**: Keeps click collection outside the NexTap Worker and may centralize third-party script management at the edge.
* **Cons**: Adds a Zaraz configuration and behavior layer that must be tested for the required custom session-summary payload, consent handling, item-level reporting, and event delivery. Its account limits and cost/availability must be confirmed for this use.
* **Reason for Rejection**: Rejected by author. The author selected GA4 Direct and explicitly rejected Zaraz as an alternative. The specific reason for rejecting Zaraz was not provided, so this draft does not infer one; record the rationale if it materially affects implementation or future reconsideration.

### Use BigQuery as the default owner-report source

* **Pros**: Gives direct access to exported event rows and supports custom aggregations by business, day, action, and item ID.
* **Cons**: GA4 Standard BigQuery export has a 1-million-events/day limit; automatic events count toward it. BigQuery storage and query charges are separate, and this path adds export monitoring and data-retention work.
* **Reason for Rejection**: Not selected as the default. The recommended first step is to prove the GA4 Data API can serve the required aggregate reports; BigQuery remains a fallback if that fails and its limits and costs are explicitly accepted.

### Redeploy all Pages output after every catalog edit

* **Pros**: Fits a simple static-site publication model and produces one deployment containing the latest profile and catalog state.
* **Cons**: A catalog-only price or item change can trigger broader artifact upload/deployment work and risks disturbing unchanged profile HTML, media, and shared assets. It weakens the desired separation between catalog freshness and profile publication.
* **Reason for Rejection**: Rejected by author: the requested behavior is to update the changed catalog output while reusing unchanged pages and artifacts, reducing unnecessary deployment and cache churn.

## Tier Limits

The owner may select a combined maximum number of trackable entities per branch profile. An entity is one supported profile action on that profile or one catalog product in that profile's catalog. Each main/branch profile has its own cap; selections on one branch do not consume another branch's allowance. The cap does not create a separate per-click GA4 event and does not increase NexTap Worker requests. Adding another selected entity increases the summary payload only when that entity is clicked; event count remains at most one summary per active branch-profile session. Payload size and GA4 report cardinality still grow with the number of selected entities and branches, so both must be measured at the T4 maximum.

| Existing plan tier | Maximum tracked entities per profile/branch |
| --- | ---: |
| T1 | 3 |
| T2 | 10 |
| T3 | 25 |
| T4 | 80 |

Apply these limits from the server-side tier entitlement for the branch's page on save and publication, not from a client-only UI check. The owner UI should show selected/maximum counts within the currently selected branch and prevent saving selections over that branch's tier cap. A downgrade must not silently delete that branch's tracking choices: preserve them as disabled overflow (while retaining the first selection order or another stable documented rule), make excess selections inactive in the next publication for that branch, and require the owner to choose replacements or upgrade before re-enabling them. Other branches retain their own selections and caps. Staging must verify the exact downgrade/re-upgrade behavior before implementation is treated as complete.

## Non-Functional Requirements

* **Privacy**: Do not send NexTap user IDs, contact data, raw referrers, or visitor-level records to NexTap storage. Obtain and honor required analytics consent. GA4 may still process its own pseudonymous browser/session identifiers, so privacy review and disclosure remain required. Disable Google Signals and advertising personalization unless separately approved.
* **Performance**: Keep core profile content and primary links usable without JavaScript. Do not load GA4 before a tracked interaction or delay navigation to send a summary. Preserve the existing profile budgets: at most 15 KiB compressed HTML, at most 15 requests through LCP, no third-party requests before LCP, and the current LCP/TTFB targets.
* **Quota and cost**: Customer clicks create no NexTap Worker invocations. Owner settings and report requests use the separate owner-service Worker and must be measured/cached. At 700 businesses × 700 visits per business per day, one summary for every interacting session is 490,000 custom events/day before GA4 automatic events; BigQuery's Standard export threshold is not a GA4 event-overage price or a safe target.
* **Publication reliability**: Keep immutable catalog payloads, verify their hashes before activation, preserve the prior reference on failures, and reconcile partial updates. The stable page-ID reference is cached for 60 seconds; staging must prove the five-minute freshness target and static delivery without a Worker.
* **Rollout**: Validate locally and in isolated staging, with synthetic data. Do not change production DNS or send customer traffic as part of this feature implementation.

## Remaining Decisions and Validation Gates

* **Consent policy:** Confirm the required consent/legal copy and supported regions before enabling the beacon; until then, the recommendation is fail-closed with tracking off where consent status is missing.
* **GA4 report proof:** Validate in the actual property that `profile_session_summary` supports business/page-branch/day/action and item-ID aggregation through the Data API at T4 payload size and the projected branch count. If GA4 cannot reliably return the branch-level item report, the owner must choose an explicitly approved BigQuery fallback or a different event model before implementation.

## Detailed Implementation Plan

### Target Files to Create or Modify

#### 1. `docs/specs/NEXTAP_LANDING_DELIVERY_AND_SUPABASE_EXIT_PRD.md` (Modify)

* **Type / Scope**: Authoritative product and architecture contract.
* **Proposed Changes**: Replace the D1 per-click collector and “no catalog events” language with GA4 Direct session summaries, owner-selected metrics, the T1–T4 combined caps, consent/privacy requirements, report access/cost limits, event best-effort semantics, selective catalog artifact updates, and the no-Worker-per-customer-click invariant. Preserve Cloudflare Web Analytics for profile views unless separately changed.

#### 2. `docs/specs/NEXTAP_PHASE_4_5_OWNER_SERVICE_EXECUTION_SPEC.md` (Modify)

* **Type / Scope**: Owner-service and catalog acceptance specification.
* **Proposed Changes**: Align analytics collection, report behavior, product-selection semantics, entitlement caps, downgrade overflow, catalog tracking configuration, selective publication, rollback, and staging evidence with the PRD. Remove the conflicting prohibition on catalog analytics and the per-click action endpoint contract.

#### 3. `docs/DATA_MODEL.md` (Modify)

* **Type / Scope**: Canonical data model and storage-boundary documentation.
* **Proposed Changes**: Document page/branch-level selected actions and products, per-profile caps, revisions, report data source, and the legacy D1 analytics table's retention/cutover role. State that pre-cutover D1 values are business-level only and cannot be divided by branch retroactively; raw GA4 event data is not copied into D1.

#### 4. `CODEBOOK.md` (Modify)

* **Type / Scope**: Domain vocabulary and stable meanings.
* **Proposed Changes**: Define a tracked entity, branch-scoped session summary, stable page/branch ID, product click, session accumulator, analytics cutover date, and catalog activation reference so code and tests use one vocabulary.

#### 5. `docs/business-owner-staff-screens-design.md` (Modify)

* **Type / Scope**: Owner and staff screen behavior contract.
* **Proposed Changes**: Add a branch picker and per-branch tracking selector with current/maximum count, supported action and item controls, hidden/deleted product state, downgrade overflow messaging, consent-disabled reporting state, branch-level reports and optional business rollup, source freshness, and report-unavailable/partial states.

#### 6. `infra/cloudflare/d1/migrations/0006_analytics_tracking_settings.sql` (Create)

* **Type / Scope**: Additive D1 schema migration.
* **Proposed Changes**: Add one page-scoped tracking-selection table for both action and product entities, with business ID, required page ID, entity type, stable entity ID, selection order, timestamps, uniqueness, and business/page foreign keys. Validate action and product ownership in the domain service. This ordered list makes the per-profile cap and downgrade behavior deterministic while allowing independent settings on every branch. Do not drop `profile_analytics_daily`; preserve its pre-cutover business-level aggregates and label them as not branch-attributable. Migration must be additive and safe on already-migrated targets.

#### 7. `workers/phase1-foundation/src/domain/entitlements.ts` (Modify)

* **Type / Scope**: Shared plan entitlement source.
* **Proposed Changes**: Re-export the canonical shared entitlement table, including `maxTrackedEntities` values T1=3, T2=10, T3=25, T4=80, without altering image or catalog-product limits. Preserve current imports and fail-closed behavior for unknown tiers.

#### 8. `workers/phase1-foundation/src/domain/catalog.ts` (Modify)

* **Type / Scope**: Catalog domain validation and snapshot creation.
* **Proposed Changes**: Read the canonical tracking-selection relation for each page, exclude hidden/deleted products from public tracking configuration, include selected product IDs in that branch's immutable catalog publication snapshot, count selections with action selections for the same page only, and preserve existing catalog product/image limits and revision conflicts.

#### 9. `workers/phase1-foundation/src/domain/analytics.ts` (Modify)

* **Type / Scope**: Analytics domain and legacy aggregate transition.
* **Proposed Changes**: Remove `recordProfileAction` as the public click write path. Preserve read support for pre-cutover D1 aggregate days only if required for historical reports; make the provider boundary explicit so D1 and GA4 dates are not double-counted. Keep any legacy aggregate retirement behind the migration/rollback policy rather than deleting historical data in this change.

#### 10. `workers/owner-service/src/ga4-analytics.ts` (Create)

* **Type / Scope**: GA4 Data API adapter and report query service.
* **Proposed Changes**: In the separate owner-service runtime, authenticate server-side using protected service credentials; request only aggregate dimensions/metrics; enforce bounded date ranges and selected page/action/item IDs; map GA4 unavailable, partial, quota, and delayed-data outcomes into explicit report states; return page-scoped results only after owner authorization. No raw event export or click write endpoint is added.

#### 11. `workers/owner-service/src/analytics-tracking.ts` (Create)

* **Type / Scope**: Tracking selection domain service.
* **Proposed Changes**: In the separate owner-service runtime, read and save action/product selections for one page/branch; validate owner membership, page-business ownership, supported keys, duplicate IDs, that profile's cap, stable selection order, product eligibility, expected revision, and downgrade overflow. Return a typed branch tracking configuration to publication and the owner UI.

#### 12. `workers/phase1-foundation/src/domain/publication.ts` (Modify)

* **Type / Scope**: Immutable profile and catalog artifact publisher.
* **Proposed Changes**: Keep normal profile publication behavior, but add a branch catalog-only publication path that creates/verifies a content-addressed catalog object and selected-product configuration, then activates only `/catalogs/{pageId}/current.json`. Reuse profile HTML, branch aliases, and media hashes for catalog-only changes. Add 60-second reference cache headers, guarded activation, idempotency, rollback, reconciliation, and exact object-integrity checks. Do not claim a static/CDN freshness target until verified against the selected Cloudflare resource and cache behavior.

#### 13. `workers/phase1-foundation/src/routes/domain.ts` (Modify)

* **Type / Scope**: Worker API routes.
* **Proposed Changes**: Remove public `POST /api/analytics/action` and its per-click write behavior. Keep any retained staff-only historical analytics read clearly separated from owner reports. Route staff catalog publication through the catalog-only publisher. Keep public static requests outside Worker routes; owner APIs belong to the separate owner-service runtime.

#### 14. `workers/phase1-foundation/src/env.ts` (Modify)

* **Type / Scope**: Runtime configuration types.
* **Proposed Changes**: Add only the publication-time GA4 measurement identifier and tracking configuration needed by static profile generation. Keep the Data API service credential out of the staff Worker and client bundle.

#### 15. `workers/phase1-foundation/src/profile-ui/site/render-site-page.ts` (Modify)

* **Type / Scope**: Static profile HTML renderer.
* **Proposed Changes**: Emit the stable business/page IDs, tracked action/item identifiers, and only the minimal published tracking configuration for the current branch. Do not load a third-party analytics script before the first tracked interaction; preserve no-JavaScript profile/contact behavior, disable duplicate GA4 page-view collection, and preserve current HTML/request budgets. Do not include private credentials.

#### 16. Prototype site scripts under `workers/phase1-foundation/public/profile-assets/site/` (Modify)

* **Type / Scope**: Public interaction and tracking client.
* **Proposed Changes**: Accumulate the current branch's selected action and product counts in memory; include its stable page ID; count one product click from the agreed primary interaction; flush at most one summary for this profile session without delaying navigation. Respect consent, handle missing/blocked GA4, bound payload size, and make no same-origin analytics request or durable visitor record.

#### 17. `scripts/export-local-publication.mjs` (Modify)

* **Type / Scope**: Local static publication exporter.
* **Proposed Changes**: Export `/catalogs/{pageId}/current.json` and its immutable branch payload consistently with runtime publication, preserve slug-alias profiles' shared page-ID reference, and verify unchanged HTML/media/shared artifact hashes for catalog-only changes. Keep export deterministic and do not turn an incremental catalog update into a full-site deployment requirement.

#### 18. `workers/owner-service/INDEX.md` (Create)

* **Type / Scope**: Owner Worker responsibility index.
* **Proposed Changes**: Document the separate owner-service runtime boundary, its auth audience, D1 access, GA4 report adapter, protected secret bindings, and the staff/public responsibilities it must not absorb.

#### 19. `workers/owner-service/src/INDEX.md` (Create)

* **Type / Scope**: Owner Worker source responsibility index.
* **Proposed Changes**: Describe the entry point, owner analytics/tracking services, and dependency boundaries.

#### 20. `workers/owner-service/src/index.ts` (Create)

* **Type / Scope**: Owner-service Worker entry point.
* **Proposed Changes**: Register owner-authenticated routes for branch-scoped tracking settings and analytics reports, validate identity and page/business grants on each request, and ensure no public profile/click route is exposed.

#### 21. `workers/owner-service/src/env.ts` (Create)

* **Type / Scope**: Owner-service runtime bindings.
* **Proposed Changes**: Define D1, owner identity verifier configuration, GA4 property and Data API secret bindings, and bounded report-cache binding if staging demonstrates one is needed. Keep staging and production secrets separate.

#### 22. `workers/owner-service/wrangler.jsonc` (Create)

* **Type / Scope**: Owner-service Cloudflare runtime configuration.
* **Proposed Changes**: Declare its isolated owner-service deployment, separate audience/host and required bindings. Do not reuse the staff Access audience or route public profile traffic through this Worker.

#### 23. `apps/owner/INDEX.md` (Create)

* **Type / Scope**: Owner application responsibility index.
* **Proposed Changes**: Describe the owner app boundary and point to tracking settings and report screens. Create this only with the Phase 2 owner app, following the rebuild plan's React/Vite direction.

#### 24. `apps/owner/package.json` (Create)

* **Type / Scope**: Owner application package manifest.
* **Proposed Changes**: Add the owner UI's existing project-approved React/Vite dependencies and scripts when the app is established; do not add analytics vendor SDKs unless the browser collection design requires them and the dependency is reviewed.

#### 25. `apps/owner/src/analytics-settings.tsx` (Create)

* **Type / Scope**: Owner tracking settings screen.
* **Proposed Changes**: After branch selection, display that page's supported actions and eligible catalog products, current/max count, save/revision errors, consent status, and downgrade overflow. Submit only page/business-authorized selected IDs; server validation remains authoritative.

#### 26. `apps/owner/src/analytics-report.tsx` (Create)

* **Type / Scope**: Owner aggregate report screen.
* **Proposed Changes**: Display daily action and item totals for the selected branch with previous-month comparison when data is complete; offer an optional business rollup; identify legacy pre-cutover totals as business-only, and show source boundary, freshness, and explicit partial/unavailable states. Never expose GA4 credentials or another business/branch's results.

#### 27. `tests/fixtures/phase1-d1/seed.sql` (Modify)

* **Type / Scope**: Deterministic local D1 fixture.
* **Proposed Changes**: Seed multiple branch profiles with independent action selections and selected/unselected catalog products for each plan tier, including a downgrade overflow case on one branch and unchanged selections on a sibling branch, without adding real business data.

#### 28. `tests/unit/phase1-entitlements.test.ts` (Modify)

* **Type / Scope**: Entitlement unit tests.
* **Proposed Changes**: Assert T1–T4 tracking caps independently of catalog and image entitlements; cover invalid/unconfigured plans.

#### 29. `tests/unit/phase1-catalog.test.ts` (Modify)

* **Type / Scope**: Catalog domain unit tests.
* **Proposed Changes**: Cover product tracking selection, unique count, hidden/deleted products, tier overflow, and unchanged existing catalog constraints.

#### 30. `tests/unit/phase1-analytics.test.ts` (Modify)

* **Type / Scope**: Analytics transition tests.
* **Proposed Changes**: Remove assertions that every click writes D1; cover legacy pre-cutover daily reads and clear source-boundary behavior if legacy history is retained.

#### 31. `tests/unit/phase1-ga4-analytics.test.ts` (Create)

* **Type / Scope**: GA4 client and report mapping tests.
* **Proposed Changes**: Test fixed event shape, business/page ID plus action/item count mapping, payload bounds, no PII/user ID, branch report query scoping, quota/error mapping, business rollups, and incomplete data states using a deterministic fake transport.

#### 32. `tests/unit/phase1-analytics-tracking.test.ts` (Create)

* **Type / Scope**: Tracking selection domain tests.
* **Proposed Changes**: Test T1/T2/T3/T4 caps, duplicate IDs, invalid action/product references, stale revisions, stable ordering, and downgrade/re-upgrade behavior.

#### 33. `tests/ui/public/public-journeys.test.ts` (Modify)

* **Type / Scope**: Browser-level static profile interaction test.
* **Proposed Changes**: Replace Worker POST assertions with browser instrumentation verifying multiple clicks become one GA4 summary, consent-denied sessions send none, navigation is not delayed, and no customer click invokes a Worker/API route.

#### 34. `tests/integration/phase1-entitlements.test.ts` (Modify)

* **Type / Scope**: D1/Worker entitlement integration tests.
* **Proposed Changes**: Replace action collector quota assertions with owner selection authorization, tier caps, report business scoping, and catalog selection persistence checks.

#### 35. `tests/integration/phase1-static-export.test.ts` (Modify)

* **Type / Scope**: Static publication/export integration tests.
* **Proposed Changes**: Verify a catalog-only change updates only that page ID's catalog payload/reference while preserving profile HTML, media, shared assets, slug aliases, sibling branches, and unrelated page hashes; verify freshness metadata and rollback export.

#### 36. `tests/integration/phase1-publication-races.test.ts` (Modify)

* **Type / Scope**: Concurrent publication/reconciliation tests.
* **Proposed Changes**: Cover catalog-reference activation races, integrity failure, stale revisions, retry idempotency, rollback, and failed pointer update while confirming the previous catalog remains active.

#### 37. `tests/integration/phase1-ga4-analytics-report.test.ts` (Create)

* **Type / Scope**: Owner report API integration tests.
* **Proposed Changes**: Verify authorization and cross-business denial, bounded date windows, cached repeated reports, source boundary/partial states, and that no customer click route exists. Use a fake GA4 adapter locally; real property validation remains an isolated staging gate.

#### 38. `tests/integration/phase1-worker-runtime.test.ts` (Modify)

* **Type / Scope**: Worker runtime entry-point tests.
* **Proposed Changes**: Verify customer click interactions never call the Worker analytics endpoint, while branch-scoped owner report/settings operations use the separate owner-service audience, routes, and bindings.

#### 39. `docs/implementation/TRACEABILITY.md` (Modify)

* **Type / Scope**: Requirement-to-code/test evidence map.
* **Proposed Changes**: Link the analytics and selective-publication requirements to the owner UI, domain services, routes, migration, renderer, tests, and GA4/Cloudflare staging evidence, following the active rebuild plan's authoritative traceability path.

#### 40. `apps/owner/src/INDEX.md` (Create)

* **Type / Scope**: Owner UI source responsibility index.
* **Proposed Changes**: Explain the analytics settings/report screen boundary and link to the owner app's shared navigation, API client, and relevant screen files.

#### 41. `workers/shared/INDEX.md` and `workers/shared/entitlements.ts` (Create)

* **Type / Scope**: Cross-runtime plan entitlement source of truth.
* **Proposed Changes**: Move or extract the T1–T4 entitlement table so the staff/publisher Worker and separate owner-service Worker use one `maxTrackedEntities` source. Update `workers/phase1-foundation/src/domain/entitlements.ts` as a compatibility re-export so existing imports remain stable. Keep every tier's catalog and image values unchanged.

#### 42. `apps/owner/src/analytics-api.ts` (Create)

* **Type / Scope**: Owner UI API client.
* **Proposed Changes**: Call the owner-service branch settings and report endpoints with the existing owner session, handle revision conflicts and explicit report status, optionally request a business rollup, and never hold GA4 credentials or query another business/page directly.

#### 43. `package.json` and `package-lock.json` (Modify)

* **Type / Scope**: Workspace scripts and dependency lock.
* **Proposed Changes**: Register the separate owner app and owner-service checks/build/test commands in the existing npm workspace convention. Add only dependencies required by the approved React/Vite owner app and existing Cloudflare runtime; do not add a GA4 client package without a documented need.

#### 44. `tests/unit/phase1-domain-real-d1.test.ts` (Modify)

* **Type / Scope**: Real local D1 domain-boundary test.
* **Proposed Changes**: Verify migration behavior for per-page action/product selections, independent branch tier caps, catalog tracking snapshots, one-branch downgrade overflow, and preservation of un-attributable historical business aggregates.

#### 45. `apps/INDEX.md` (Create)

* **Type / Scope**: Frontend applications responsibility index.
* **Proposed Changes**: Identify the public/staff/owner application boundaries and link to the owner application. Do not place Worker domain rules in browser applications.

### Implementation Order

1. Amend the PRD, Phase 4.5 spec, data model, Codebook, and owner-screen contract so the old D1 click collector and “no catalog events” behavior have one replacement source of truth.
2. Add the additive migration and `maxTrackedEntities` entitlement, then implement and test save/read validation for action and product selections. Preserve the legacy D1 analytics table and expose the cutover boundary.
3. Implement the GA4 adapter and protected owner report route with local fake transport, bounded query/cache policy, business-and-page authorization, branch report status, and optional business rollups. Do not enable a live client beacon until actual-property report tests and consent policy pass.
4. Update the renderer and public client so selected clicks accumulate in memory and produce one best-effort GA4 summary. Remove all click-triggered Worker calls, then update browser/runtime tests.
5. Split catalog-only publication from profile publication. Publish and verify immutable catalog payload first; activate the small stable reference last; preserve rollback and reconcile failures. Update local export to match runtime behavior.
6. Build the owner selection/report screens in Phase 2 using the approved owner-app structure, test RTL/LTR and keyboard/touch behavior, and connect only to authorized APIs.
7. Run local unit, D1/runtime integration, browser, static-export hash, authorization, and build checks. Then use isolated staging to validate GA4 Data API cardinality and quotas, consent and delivery, Worker invocation counts, catalog freshness, cache behavior, rollback, and account-specific costs. Keep production DNS/customer traffic unchanged until all project gates pass.

### Verification Plan

* **Compilation and static checks**: `npm run check:types`, `npm run check:lint`, `npm run check:architecture`, `npm run check:docs`, `npm run check:file-budget`, and `npm run build`.
* **Focused tests**: `npx vitest run tests/unit/phase1-entitlements.test.ts tests/unit/phase1-catalog.test.ts tests/unit/phase1-analytics.test.ts tests/unit/phase1-ga4-analytics.test.ts tests/unit/phase1-analytics-tracking.test.ts tests/unit/phase1-domain-real-d1.test.ts`.
* **Integration and browser tests**: `npx vitest run tests/ui/public/public-journeys.test.ts tests/integration/phase1-entitlements.test.ts tests/integration/phase1-static-export.test.ts tests/integration/phase1-publication-races.test.ts tests/integration/phase1-ga4-analytics-report.test.ts tests/integration/phase1-worker-runtime.test.ts`.
* **Local acceptance**: Use isolated D1/R2-compatible runtime bindings; compare artifact hashes for catalog-only changes; assert no click-triggered Worker request, correct report authorization, and deterministic event counts.
* **GA4 staging acceptance**: Verify custom event/item reporting, projected distinct business and page IDs across all branches, Data API quotas/cardinality, automatic-event-inclusive daily volume, processing delay, retention, consent-denied behavior, and independent T4 payloads per branch against a non-production GA4 property.
* **Cloudflare staging acceptance**: Verify the static reference and immutable catalog payload are directly delivered without a Worker, freshness within five minutes, rollback and failed-write safety, zero unrelated artifact/hash changes, and actual object update/cache/purge cost.
* **No claim of completion**: Local fakes prove integration contracts only. GA4 account limits, consent policy, and CDN freshness are not passed until fresh staging evidence exists.

## Additional Resources

* [Active migration PRD](../specs/NEXTAP_LANDING_DELIVERY_AND_SUPABASE_EXIT_PRD.md)
* [Phase 4.5 owner-service and catalog specification](../specs/NEXTAP_PHASE_4_5_OWNER_SERVICE_EXECUTION_SPEC.md)
* [Cloudflare profile analytics research](../research/CLOUDFLARE_PROFILE_ANALYTICS_OPTIONS_20261114.md)
* Analytics domain implementation (`domain/analytics.ts`, the legacy collector, since removed)
* [Publication domain implementation](../../workers/phase1-foundation/src/domain/publication.ts)
* [GA4 Data API](https://developers.google.com/analytics/devguides/reporting/data/v1)
* [GA4 BigQuery export limits](https://support.google.com/analytics/answer/9358801?hl=en)

*Drafted with EGM.*

---
Status: proposed; draft execution specification subordinate to the active migration PRD; implementation remains gated
Owner: abdelrahman-elseht
Supersedes: none
Path globs: ["workers/**", "infra/cloudflare/**", "docs/specs/**", "src/lib/cards/**"]
Topic tags: migration, phase-4, cards, qr, nfc, manufacturing, d1
---

# NexTap Phase 4 Execution Specification

> The [rebuild plan](../REBUILD_EXECUTION_PLAN.md) governs the current work. Use this specification for target behavior and acceptance. Earlier phase sequencing, repository paths, and dated evidence describe the prior implementation.

**Status:** Phase 4 administratively closed by owner direction on 2026-11-22. This draft remains the technical contract; its acceptance gates remain unresolved for final migration recheck.
**Date:** 2026-11-18
**Parent contract:** [Landing Delivery and Supabase Exit PRD](NEXTAP_LANDING_DELIVERY_AND_SUPABASE_EXIT_PRD.md)

## Purpose

The owner-directed administrative closeout is recorded in the [2026-11-22 Phase 3/4 closeout](../research/PHASE_3_4_OWNER_DIRECTED_CLOSEOUT_20261122.md). It does not change this specification's acceptance criteria or establish production readiness.

Phase 4 moves card resolution and internal manufacturing workflows to the Cloudflare target while preserving every printed QR/NFC destination. It verifies D1 query behavior on 10,000 cards and expands target CSV/ZIP export support to 10,000 cards. The current legacy ZIP exporter rejects batches above 1,000 cards, so the larger target export bound is an explicit behavior change.

This document defines the Phase 4 contract. It authorizes no production data, route, DNS, or configuration changes.

## Entry Gates and Scope

Phase 0, Phase 1, Phase 2, and Phase 3 exit gates must pass before Phase 4 implementation or staging acceptance. Phase 2 migrates card identities, tokens, serials, current assignments/statuses, and history. Phase 4 implements runtime card resolution, lifecycle operations, inventory, and manufacturing exports.

In scope:

- Resolve permanent `/c/{token}` URLs using the token's current eligible active assignment.
- Preserve `/b/{slug}` direct-profile QR/NFC URLs and their indefinitely retained, non-reassignable historical aliases.
- Implement assignment, reassignment, activation/deactivation, replacement, batch creation, assignment history, inventory filters/search, and ZIP/CSV exports.
- Prove query and export behavior against the actual D1 schema and Cloudflare-compatible runtime.

Out of scope:

- Changing QR codes, NFC values, token identities, direct-profile URLs, or the profile publication/rendering path.
- Making KV the authority for card state, revocation, assignment, slug ownership, or alias retention.
- Changing public profile content or adding a Worker/database lookup to the warm `/b/{slug}` path.
- Production routing and cutover, which belong to Phase 5.

## URL and Card Contracts

Card tokens and serials retain their existing values. An active card resolves to its current eligible published page; reassignment changes the resolved page without changing the card URL. Unassigned, disabled, invalid, or otherwise ineligible tokens show the existing branded unavailable state. Status changes become visible within the approved freshness bound, and KV is never the sole authority for those transitions.

Delivery (owner decision 2026-12-07): Phase 3 builds and proves static per-card `/c/{token}` artifacts with single-file rewrite and purge. Phase 4 card state changes call that artifact interface instead of adding a per-tap Worker/D1 lookup. If the Phase 3 proof fails, Phase 4 implements a Worker resolver with a short edge cache invalidated on card changes. The parent PRD Decision Status holds the full contract.

Direct-profile QR/NFC URLs have no token indirection. Every historical direct-profile slug remains reserved for its original page indefinitely, including after production cutover. Do not expire or reassign aliases. The approved Menu link remains `/b/{slug}/menu` when enabled; the card resolver does not call the Menu product.

All business-scoped admin operations require an explicit canonical business ID and application-level authorization. Assignment, status, and replacement changes write idempotent history/audit records with the same transaction and retry guarantees required by the Phase 2 contract.

## D1 Query and Export Workload

Before adding or removing a card index, capture the actual D1 query plans for inventory listing, status/batch/page filters, assignment history, and serial/token search. Use a 10,000-card fixture and record rows returned, rows examined when observable, query plan, latency, and result order. Preserve current substring-search behavior unless a separate product decision approves a change; ordinary B-tree indexes do not make `%term%` searches selective.

Target CSV and ZIP exports must include every selected card exactly once in deterministic order, with unchanged CSV columns, ZIP contents, filenames, and QR/token values for outputs within the legacy 1,000-card limit. Phase 4 expands the accepted export size to 10,000 cards. For more than 10,000 selected cards, reject the request before generating output with a clear validation error. Preserve each legacy batch code exactly because it is a stable manufacturing identifier used in admin and export filenames. New target-created batches use a unique `BATCH-*` code; migration placeholders for target-only rows use `BATCH-MIGRATED-<id>`. Use stable keyset pagination and incremental/streamed output if supported by the target runtime. Prove bounded response size, peak memory, CPU time, and retry behavior at the 10,000-card limit; do not build an unbounded full-batch snapshot and ZIP/CSV in memory.

Do not add indexes speculatively. The existing candidate schema contains indexes that may duplicate UNIQUE indexes; confirm plans on the reviewed final schema and remove redundancy only through a new forward migration, never by editing a migration already applied to a remote database.

## Implementer Contract

### Prerequisites and Environment

Do not begin implementation or staging acceptance until the PRD exit gates for Phases 0 through 3 pass with evidence. Phase 2 migration owns card IDs, token/serial values, batch codes, current status/assignment, and assignment history; Phase 4 consumes the reconciled records. Phase 3 must already provide the eligible publication state used by card resolution. Do not treat planned, waived, or unverified evidence as a passed gate.

Use the existing Cloudflare development and isolated staging resources declared in `infra/cloudflare/phase1-runtime.wrangler.toml`; the staging D1 identity is also pinned in `infra/cloudflare/phase2-admin-staging.wrangler.toml`. Runtime bindings are `NEXTAP_DB` and `NEXTAP_SLUG_CACHE`; do not add KV as card-state authority. The schema is in `infra/cloudflare/d1/migrations/0001_phase1_core_schema.sql` and forward migrations through `0007_publication_candidates.sql`. The current Worker entry point is `workers/phase1-foundation/src/index.ts`. Implement card application services under `workers/phase1-foundation/src/cards/` and route integration in that Worker, adding later numbered schema migrations under `infra/cloudflare/d1/migrations/` only when query-plan evidence requires a schema change. Keep the Next.js card routes and admin screens as compatibility references at `src/app/c/[token]/route.ts`, `src/app/admin/cards/`, and `src/lib/cards/`.

The CLI requires a Wrangler-authenticated Cloudflare account and access to the selected non-production resources. For automation, `CLOUDFLARE_ACCOUNT_ID` is the non-secret account identifier and `CLOUDFLARE_API_TOKEN` is the least-privilege secret token. Supply them through the process environment or CI secret store, never a committed env file, command-line argument, browser variable, or test fixture. For staging requests protected by Access, the Worker reads `ACCESS_TEAM_DOMAIN` and `ACCESS_AUD` from the selected Wrangler environment configuration. These are non-secret verifier settings. `.env.cloudflare.example` also lists `CLOUDFLARE_ACCESS_TEAM_DOMAIN` and `CLOUDFLARE_ACCESS_AUD`, but those names do not populate the Worker's Wrangler vars unless an explicit script maps them. Do not put Access verifier settings in a secret store solely because of their names. Current live resource/auth state is not verified by this spec, so recheck identity, resource names/IDs, and staging health before execution. Use synthetic fixtures in a disposable local D1 or isolated staging target; never run the 10,000-card workload against production.

### Implementation Sequence

1. **Recorded on 2026-11-18.** The legacy card compatibility fixture (`tests/fixtures/phase4-cards/legacy-compatibility.json`) records synthetic inputs, expected outcomes, and source paths for resolution, contact downloads, assignment, history, inventory, batches, and manufacturing exports. The fixture is baseline evidence. Steps 2–6 remain gated by the prior phase exits.
2. Implement `/c/{token}` resolution and card state transitions in the Worker card service. Read canonical card and page/publication state from D1. Keep status transitions and assignment history/audit writes atomic and idempotent, enforce capability and explicit business scope, and ensure retries cannot duplicate history or overwrite a conflicting token/serial.
3. Implement inventory list/filter/search/history and batch creation using bounded pagination. Preserve substring-search behavior unless a separately approved product decision changes it. Record query plans and baseline latency against the current final schema before deciding on indexes.
4. Implement CSV and ZIP exports with deterministic ordering, preserved legacy batch codes and filenames, exact token/serial/URL values, complete 10,000-card output, and bounded memory/CPU. Verify retries and interrupted requests do not yield a falsely complete artifact.
5. Run the 10,000-card synthetic workload locally against the actual D1 migrations, then repeat relevant read and export checks against isolated Cloudflare staging. Capture schema/migration hashes, query plans, result counts/order, latency, bytes, peak memory, CPU, and reconciliation totals. Do not use production data or production bindings.
6. Verify the profile route remains independent of card lookup, Worker execution, and D1/KV access on warm `/b/{slug}` delivery. No Phase 4 card change may alter the public profile rendering path.

### Tests and Evidence

Add focused Worker/card service tests under `tests/unit/phase4-cards/` for resolution states, reassignment, activation/deactivation, replacement, batch creation, authorization denial, business scoping, history/audit idempotency, search/filter ordering, and export compatibility. Add D1-local integration coverage that applies the checked-in migrations and runs the actual inventory/history/search queries. Test export bounds at 1,000, 1,001, 10,000, and 10,001 selected cards. Assert complete row/ZIP-entry counts, uniqueness, stable order, token/serial preservation, success through 10,000, and explicit rejection at 10,001. This records the legacy ZIP limit and proves the target expansion. Keep existing `tests/unit/card-route.test.ts`, `tests/unit/card-assignment-route.test.ts`, `tests/unit/card-manufacturing.test.ts`, and `tests/unit/inventory-api.test.ts` as compatibility coverage while those legacy routes remain supported.

From repository root, run the focused suite and repository checks:

```sh
npm test -- tests/unit/phase4-cards tests/unit/card-route.test.ts tests/unit/card-assignment-route.test.ts tests/unit/card-manufacturing.test.ts tests/unit/inventory-api.test.ts
npm run typecheck
npm run lint
npm run build
npm run check:stories
```

Run targeted Cloudflare-local/isolated-staging journeys for token resolution, lifecycle transitions, authorization denial, inventory, and exports. Select mapped target stories with `npm run select:stories -- --paths <changed-paths> --track cloudflare-target`, inspect pairs with `npx e2e list`, and execute the matching story-tagged tests. Record passing command output, fixture identity, test target, resource identity (names/IDs only), schema hash, and workload report. Do not report skipped, unavailable, or legacy-only results as target evidence.

### Exit Gate and Rollback

Phase 4 is accepted only when the PRD exit gate passes and evidence covers every card token/direct-profile URL, resolution and unavailable state within the approved freshness bound, lifecycle authorization/history behavior, 10,000-card D1 query correctness and measured plans/latency, and complete deterministic CSV/ZIP output within measured runtime limits. Report any unmeasured query or resource limit as an unresolved gate. Phase 4 acceptance does not authorize production traffic, DNS, route, or data changes; those remain Phase 5 work.

Deploy and test only in isolated staging. If a service change fails, restore the previous staging Worker version/configuration and retain the prior D1 state. If a test mutation or import partially writes, stop, reconcile against the synthetic fixture, and restore the isolated D1 from its verified pre-test snapshot or recreate the disposable target. Never repair by overwriting a conflicting token, serial, alias, or assignment. Preserve the prior production route and compatibility source as the rollback baseline until Phase 5 separately authorizes cutover.

## Acceptance Evidence

| Area | Pass condition | Evidence |
| --- | --- | --- |
| URL preservation | Every inventoried token and direct-profile URL reaches the same current page/assignment as before migration; historical slugs are never reassigned. | Redacted URL/token migration manifest and staging resolution matrix |
| Resolution states | Active, reassigned, unassigned, disabled, invalid, and replaced cards return the correct destination or unavailable state within the approved freshness limit. | Focused service and staging tests with transition timestamps |
| Authorization and history | Allowed/denied capability and business-scope cases pass; each state change is retry-safe and leaves complete assignment/audit history. | Application contract tests and audit/history reconciliation |
| D1 workload | Real list/filter/history/search queries run on 10,000 cards with captured plans and latency; result sets and sort order match the required behavior. | Query-plan and workload report tied to the tested schema hash |
| CSV/ZIP exports | 10,000-card exports are complete, deterministic, compatible, and stay within measured runtime memory/CPU/response bounds. | File comparison, row reconciliation, timing, output-size, and resource report |
| Profile isolation | Card routes do not add a database or Worker dependency to the warm `/b/{slug}` profile path. | Route configuration/source review and profile-path runtime evidence |

## Failure and Rollback

If imported identities, assignment history, URL destinations, query results, or export content do not reconcile, stop the rollout and quarantine the affected target data for explicit repair. Do not overwrite a conflicting token, serial, or slug. Keep the prior production route and data source available until Phase 5 approves a canary. Exercise rollback of the Phase 4 service deployment in staging before cutover.

## Phase Boundary

Phase 4 can proceed only after the earlier phases pass their exit gates. Its successful staging evidence becomes an input to Phase 5; it does not itself authorize production traffic changes. The PRD remains authoritative for cutover, the Vercel/Supabase recovery window, and Phase 6 decommissioning.

# Phase 4.5 Hosted Owner Rollout Investigation

**Date:** 2026-11-22<br>
**Status:** Investigation only; no new hosted journey or activation evidence was obtained.<br>
**Authority:** The active [migration PRD](../specs/NEXTAP_LANDING_DELIVERY_AND_SUPABASE_EXIT_PRD.md) and [Phase 4.5 execution specification](../specs/NEXTAP_PHASE_4_5_OWNER_SERVICE_EXECUTION_SPEC.md). This note supplements, and does not rewrite, the [integration acceptance ledger](PHASE_4_5_INTEGRATION_ACCEPTANCE_20261120.md).

## Scope and safety

Reviewed the active repository instructions, continuation checkpoint, Phase 4.5/5 gates, prior integration evidence, hosted Worker configs, and E2E configs. No production configuration, data, DNS, or service was changed. No hosted mutation was attempted. No credentials or token values are recorded here.

The repository identifies an isolated acceptance target: Worker `nextap-phase45-acceptance-20261120-1552-bc4f`, Pages project `nextap-phase45-acceptance-20261120-1552-bc4f`, D1 database `nextap-phase45-acceptance-20261120-1552-bc4f-db`, and dedicated public/private R2 buckets. Its documented public test origin is `https://nextap-phase45-acceptance-20261120-1552-bc4f.pages.dev`. Existing dated evidence records the synthetic branch route `/b/phase45-acceptance-synthetic-owner-branch` returning HTTP 200 with bytes matching its D1 HTML manifest. The corresponding operation was reported delivered after recovery, but its historical receipt fields remained stale; this was bounded synthetic publication evidence, not Part 8 acceptance.

Current `e2e.phase45-catalog.config.ts` and `e2e.phase4-owner.config.ts` launch local static fixture servers. They are useful for local mocked journeys, but they do not target hosted Access, Worker, D1, Pages, or R2 contracts. The acceptance configuration names the isolated hosted resources; a D1 token exists as a required environment variable in the bootstrap script, but this investigation did not read or use its value. No hosted E2E runner configuration with explicit staging mutation guards is present in the inspected current files.

## Browser and hosted journey result

The documented Windows CDP workflow was attempted with `chrome-devtools-axi` auto-connect to preserve the existing Chrome session. The default bridge port was occupied; a separate bridge session on port 9232 reported that the attached CDP target had gone away. The existing Windows Chrome session therefore could not be inspected or used safely. No new browser profile was launched, no owner credentials were used, and no screenshots were captured in this investigation.

No new hosted browser journey, authenticated owner route, media upload/privacy check, catalog route, scheduled transition, rollback, alert delivery, cost readback, or recovery export/replay was run. The last integration ledger remains the source for prior observations: one synthetic publication and canonical-route hash match succeeded, while hosted media, integrated catalog/CDN, schedule freshness/recovery, rollback, alert delivery, account-specific cost, low-end Android, and support restore remain open or unverified.

## Owner and Phase 5 evidence

The bootstrap utility contains an explicit synthetic acceptance business/page and an invited owner identity. Those are isolated fixture details, not a real owner acknowledgement, a per-business production activation decision, or a Phase 5 production portfolio selection. No repo record identifies a named existing production portfolio with controlled source data approved for the Phase 5 comparison. No production candidate is authorized by the current gate state.

The following decisions/evidence must come from the product owner or an authorized operator; this investigation does not make them:

- Acknowledgement that rollback to the compatibility origin does not reverse owner-only D1 changes automatically and may require manual text re-entry and image re-upload.
- The explicit per-business activation plan and record: business/page scope, responsible owner, approved service enablement, timing, and rollback contact. Real owner service remains disabled until Phase 4.5 acceptance and the recovery rehearsal pass.
- Selection and authorization of one already-production portfolio as Phase 5's migration test candidate, plus access to controlled/verified source data for end-to-end comparison.

## Commands and results

- Read-only repo inspection of `AGENTS.md`, `AGENT_MEMORY.md`, active migration PRD, Phase 4.5 specification, integration ledger, Phase 3/4 closeout, Worker configs, and E2E configs: completed.
- `npx -y chrome-devtools-axi --help`: succeeded; confirmed CLI auto-connect workflow and bridge flags.
- `CHROME_DEVTOOLS_AXI_AUTO_CONNECT=1 npx -y chrome-devtools-axi pages`: failed; port 9224 was occupied.
- `CHROME_DEVTOOLS_AXI_AUTO_CONNECT=1 CHROME_DEVTOOLS_AXI_SESSION=phase45-investigation CHROME_DEVTOOLS_AXI_PORT=9232 npx -y chrome-devtools-axi pages`: failed; attached CDP target had gone away.
- Hosted acceptance E2E: not run because the current configs use local static fixtures and the existing Chrome session could not be attached. No hosted screenshots produced.

## Disposition

Phase 4.5 Part 8 remains unaccepted. Owner activation acknowledgement and per-business activation evidence remain absent. Phase 5 remains blocked on a named, authorized production portfolio and its controlled-source comparison, in addition to the other Phase 5 gates. This note records investigation status only and is not a closeout or waiver.

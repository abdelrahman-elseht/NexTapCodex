# Operational runbooks

Purpose: Provides repeatable recovery and operational procedures for the rebuild runtime.

Boundary: Procedures do not provision resources or contain credentials; environment-specific facts belong in `infra/cloudflare` and dated research.

Important files: `RESTORE_ONE_CAFE.md` (restore one café's data on staging from a backup, through the Staging workflow; open orders, phones, stamps and nightly totals after it); `PHASE_4_5_OWNER_SERVICE_RECOVERY.md`; `CLAUDE_ORCHESTRATOR_HANDOFF.md` (how a new Claude session continues the orchestration: delegation lanes, decisions, current state, next steps); `continuation-prompt-cloud.md` (paste-ready brief for a cloud orchestrator that has GitHub access only, 2026-12-17); `ONBOARDING_RUN3_HANDOFF.md` (owner wizard: run-3 findings P1–P15 incl. a UX review , prepare-ahead plan and performance waste, owner AI decisions of 2026-12-21, how to run and measure, next steps); `FINISH_PLAN.md` (agreed audit, debate outcome and ordered slices from the j10 branches to production).

Navigation: Parent [docs index](../INDEX.md); related issue records are in [docs/known-issues](../known-issues/INDEX.md).

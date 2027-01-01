# Operational runbooks

Purpose: Provides repeatable recovery and operational procedures for the rebuild runtime.

Boundary: Procedures do not provision resources or contain credentials; environment-specific facts belong in `infra/cloudflare` and dated research.

Important files: `RESTORE_ONE_CAFE.md` (restore one café's data on staging from a backup, through the Staging workflow; open orders, phones, stamps and nightly totals after it); `PHASE_4_5_OWNER_SERVICE_RECOVERY.md`; `CLAUDE_ORCHESTRATOR_HANDOFF.md` (the entry point for a new cloud Claude session: owner rules, roles and the testing split, decisions in force, current state, gates, cost guardrails, next steps); [`handoff-telegram/`](handoff-telegram/INDEX.md) (temporary: how to continue the Telegram assistant, started 2027-01-01); `continuation-prompt-cloud.md` (history: the 2026-12-17 cloud brief for the guest-page speed rounds); `ONBOARDING_RUN3_HANDOFF.md` (owner wizard: run-3 findings P1–P15 incl. a UX review , prepare-ahead plan and performance waste, owner AI decisions of 2026-12-21, how to run and measure, next steps); `FINISH_PLAN.md` (agreed audit, debate outcome and ordered slices from the j10 branches to production).

Newest handoff: [handoff-2026-12-26-evening](handoff-2026-12-26-evening/START_HERE.md), the UI/UX refactor: where to start, the status, and the approved new café setup pictures. Earlier: [handoff-2026-12-26](handoff-2026-12-26/INDEX.md), [handoff-2026-12-25](handoff-2026-12-25/INDEX.md), [handoff-2026-12-24](handoff-2026-12-24/INDEX.md).

Navigation: Parent [docs index](../INDEX.md); related issue records are in [docs/known-issues](../known-issues/INDEX.md).

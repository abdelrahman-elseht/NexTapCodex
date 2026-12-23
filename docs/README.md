# Migration documentation index

This tree keeps the current Cloudflare target, migration acceptance requirements, resource/runbook guidance, and the latest owner decisions and evidence. Archived implementation tasks, legacy architecture maps, old handovers, application source, and package/config files are intentionally absent.

## Target and product contracts

- [Product contract](product/PRODUCT.md) captures the audience, workflows, brand, and target-runtime invariants without carrying forward the old implementation.
- [Target architecture](ARCHITECTURE.md) defines Cloudflare runtime boundaries and local/staging/production parity.
- [Testing and acceptance guide](TESTING.md) defines target test layers and evidence requirements.
- [Landing delivery and Supabase exit PRD](specs/NEXTAP_LANDING_DELIVERY_AND_SUPABASE_EXIT_PRD.md) is authoritative for target architecture, URLs, migration scope, security, performance, operations, and exit criteria.
- [Rebuild execution plan](REBUILD_EXECUTION_PLAN.md) defines the current sequence and release gates for rebuild tasks. Consult its design-reference requirements when the task falls within its scope.
- [User and admin stories](specs/USER_ADMIN_STORIES.md) records customer, staff, owner, card, and manufacturing outcomes to preserve.
- [Data model](DATA_MODEL.md) and [CODEBOOK](../CODEBOOK.md) provide current/target entity relationships and stable domain terms.

## Detailed acceptance specifications

The execution specifications below remain domain contracts and test inventories. Their historical phase sequencing is not the implementation sequence for this clean rebuild. Follow the three current rebuild phases in the execution plan.

- [Phase 0 routing plan](specs/NEXTAP_PHASE_0_EXECUTION_PLAN.md)
- [Phase 1 environments and controls](specs/NEXTAP_PHASE_1_EXECUTION_SPEC.md)
- [Phase 2 administration and data](specs/NEXTAP_PHASE_2_EXECUTION_SPEC.md)
- [Phase 3 static publication and media](specs/NEXTAP_PHASE_3_EXECUTION_SPEC.md)
- [Phase 4 cards and manufacturing](specs/NEXTAP_PHASE_4_EXECUTION_SPEC.md)
- [Phase 4.5 owner service and catalog](specs/NEXTAP_PHASE_4_5_OWNER_SERVICE_EXECUTION_SPEC.md)
- [Staging scenario checklist](PHASE_4_5_STAGING_E2E_CHECKLIST.md)
- [Owner-service recovery runbook](runbooks/PHASE_4_5_OWNER_SERVICE_RECOVERY.md)
- [Known target issues index](KNOWN_ISSUES.md)
- [Owner-service known issues](known-issues/owner-service.md)

## Cloudflare operations

- [Cloudflare resource and environment inventory](../infra/cloudflare/README.md)
- [Authenticated Cloudflare resource snapshot (2026-11-30)](../infra/cloudflare/RESOURCE_SNAPSHOT_20261130.md)
- [Phase 1 environments](../infra/cloudflare/PHASE_1_ENVIRONMENTS.md)
- [Access and authorization controls](../infra/cloudflare/PHASE_1_CONTROLS.md)
- [Operations](../infra/cloudflare/PHASE_1_OPERATIONS.md)
- [Recovery](../infra/cloudflare/PHASE_1_RECOVERY.md)
- [D1 schema decisions](../infra/cloudflare/d1/SCHEMA_DECISIONS.md)
- [D1 schema review](../infra/cloudflare/d1/PHASE_1_SCHEMA_REVIEW.md)
- [Recurring Cloudflare setup issue](known-issues/cloudflare-setup.md)

## Current decisions and evidence

- [Owner-selected analytics and branch catalog publication](designs/OWNER_SELECTED_ANALYTICS_AND_BRANCH_CATALOG_PUBLICATION.md): its selective catalog publication design still applies; its GA4 analytics part is history (GA4 was replaced on 2026-12-13 by NexTap's own tap counter, [execution plan](REBUILD_EXECUTION_PLAN.md) task 5).

- [Profile delivery baseline and migration audit](research/LANDING_PAGE_CLOUDFLARE_MIGRATION_AUDIT.md)
- [Profile feature, cost, and performance analysis](research/CLOUDFLARE_PROFILE_FEATURES_COST_AND_PERFORMANCE_20261114.md)
- [Phase 0 owner decision](research/PHASE_0_P0_4_DECISION_REVIEW.md)
- [Phase 1 closeout status](research/PHASE_1_CLOSEOUT_STATUS_20261114.md)
- [Phase 1 owner decision packet](research/PHASE_1_OWNER_DECISION_PACKET_20261114.md)
- [Static JavaScript artifact delivery decisions](research/PHASE_1_PHASE_3_JS_DELIVERY_HANDOFF.md) records cache and rollback requirements for scripts.
- [Phase 2 recovery rehearsal](research/PHASE_2_D1_RECOVERY_REHEARSAL_20261115.md)
- [Phase 2 staging parity evidence](research/PHASE_2_STAGING_ADMIN_CARD_VERIFICATION_20261115.md)
- [Phase 3/4 owner-directed closeout and remaining recheck](research/PHASE_3_4_OWNER_DIRECTED_CLOSEOUT_20261122.md)
- [Phase 4.5 integration acceptance evidence](research/PHASE_4_5_INTEGRATION_ACCEPTANCE_20261120.md)
- [Phase 4.5 performance and cost evidence](research/PHASE_4_5_CATALOG_PERFORMANCE_COST_20261122.md)
- [Phase 4.5 media authorization evidence](research/PHASE_4_5_MEDIA_AUTHORIZATION_EVIDENCE_20261122.md)
- [Phase 4.5 scheduler/recovery evidence](research/PHASE_4_5_SCHEDULER_RECOVERY_ALERT_EVIDENCE_20261122.md)

Read the dated evidence as facts about the named environment and date. The rebuild plan distinguishes accepted decisions from unverified deployment and production gates.

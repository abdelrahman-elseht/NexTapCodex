# Cloudflare resource and environment reference

This directory preserves the current Cloudflare environment inventory and operating decisions. It contains no credentials. The rebuild agent must verify each resource in the authenticated account before reuse, creation, or modification.

## Resource and operational records

- [Phase 1 environments](PHASE_1_ENVIRONMENTS.md) records development/staging resource names and bindings.
- [Access and authorization controls](PHASE_1_CONTROLS.md) records the Access/application authorization split and boundary conditions.
- [Operations](PHASE_1_OPERATIONS.md) records monitoring and on-call expectations.
- [Recovery](PHASE_1_RECOVERY.md) records backup/restore work and operational gaps.
- [D1 schema decisions](d1/SCHEMA_DECISIONS.md) and [schema review](d1/PHASE_1_SCHEMA_REVIEW.md) record owner-approved target data decisions.
- [Owner-service recovery](../../docs/runbooks/PHASE_4_5_OWNER_SERVICE_RECOVERY.md) is the operating runbook for owner identity, publication rollback, and recovery.

## Clean-rebuild direction

- Use Wrangler to run the target Worker code and local bindings. Build outputs should be served by the same Worker assets bindings locally and in staging.
- Keep development, staging, and future production Workers, D1 databases, R2 buckets, KV namespaces, Access apps, and secrets isolated according to the PRD.
- Check the authenticated account before creating a resource. Reuse a verified existing resource where it matches the intended environment. Do not assume that this document proves a resource is currently deployed or healthy.
- Provision development and staging first. After acceptance, provision isolated production resources and deploy the exact same release with synthetic fixtures behind Access or unrouted preview endpoints. Do not attach the production public hostname or route customers. Supabase access and customer-data migration are follow-up work.
- Store generated Cloudflare API tokens in protected runtime/CI secret stores. Do not place tokens in this directory or include them in logs or reports.

## Primary contract

The [Landing Delivery and Supabase Exit PRD](../../docs/specs/NEXTAP_LANDING_DELIVERY_AND_SUPABASE_EXIT_PRD.md) owns Cloudflare routing, immutable publication, data, security, performance, backup, recovery, migration, and cutover requirements. The [rebuild plan](../../docs/REBUILD_EXECUTION_PLAN.md) and [AI handoff prompt](../../docs/AI_HANDOFF_PROMPT.md) describe the clean full implementation task, existing authenticated Cloudflare access, and explicit deferred data-migration boundary.

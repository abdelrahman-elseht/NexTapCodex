# Release scripts

Purpose: The release pipeline's own steps (infra/cloudflare/RELEASE.md).

Boundary: Checks, lookups, one Access clean-up, the one-café restore plan and the read-only daily cost check called by `.github/workflows/tests.yml`, `staging.yml`, `cost-check.yml` and `backup-check.yml` (started each morning by `timers.yml`); builds and deploys stay in the parent folder.

Important files: `check-migrations.mjs` (migration numbers unique and in order, and no migration that already ran is changed), `staging-access.mjs` (reads staging's staff Access sign-in settings from the Cloudflare account for the deploy), `remove-owner-access.mjs` (deletes only the old "NexTap staging owners" Access app, since owners sign in by emailed code), `restore-one-cafe.mjs` (plans, rehearses on an in-memory copy and checks a restore of one café's D1 rows from a backup export, for the Staging workflow's restore actions; [runbook](../../docs/runbooks/RESTORE_ONE_CAFE.md)), `cost-check.mjs` (reads Cloudflare's usage meters for the month and yesterday, splits them into production, staging, demo and other by resource name, projects the bill and warns; read-only, Phase 3 task 7), `cost-prices.mjs` (the prices, included amounts and arithmetic it uses, unit-tested in `tests/unit/cost-prices.test.ts`), `backup-check.mjs` (finds last night's "Staging backup" run and checks its export unzips and holds tables; read-only, for `.github/workflows/backup-check.yml`, unit-tested in `tests/unit/backup-check.test.ts`).

Navigation: Parent [scripts index](../INDEX.md).

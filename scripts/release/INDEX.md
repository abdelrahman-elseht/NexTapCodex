# Release scripts

Purpose: The release pipeline's own steps (infra/cloudflare/RELEASE.md).

Boundary: Checks, lookups, one Access clean-up and the one-café restore plan called by `.github/workflows/tests.yml` and `staging.yml`; builds and deploys stay in the parent folder.

Important files: `check-migrations.mjs` (migration numbers unique and in order, and no migration that already ran is changed), `staging-access.mjs` (reads staging's staff Access sign-in settings from the Cloudflare account for the deploy), `remove-owner-access.mjs` (deletes only the old "NexTap staging owners" Access app, since owners sign in by emailed code), `restore-one-cafe.mjs` (plans, rehearses on an in-memory copy and checks a restore of one café's D1 rows from a backup export, for the Staging workflow's restore actions; [runbook](../../docs/runbooks/RESTORE_ONE_CAFE.md)).

Navigation: Parent [scripts index](../INDEX.md).

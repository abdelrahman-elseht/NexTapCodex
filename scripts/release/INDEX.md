# Release scripts

Purpose: The release pipeline's own steps (infra/cloudflare/RELEASE.md).

Boundary: Checks and lookups (and one Access clean-up) called by `.github/workflows/tests.yml` and `staging.yml`; builds and deploys stay in the parent folder.

Important files: `check-migrations.mjs` (migration numbers unique and in order, and no migration that already ran is changed), `staging-access.mjs` (reads staging's staff Access sign-in settings from the Cloudflare account for the deploy), `remove-owner-access.mjs` (deletes only the old "NexTap staging owners" Access app, since owners sign in by emailed code).

Navigation: Parent [scripts index](../INDEX.md).

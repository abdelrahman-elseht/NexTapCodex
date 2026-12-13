# Release scripts

Purpose: The release pipeline's own steps (infra/cloudflare/RELEASE.md).

Boundary: Read-only checks and lookups called by `.github/workflows/tests.yml` and `staging.yml`; builds and deploys stay in the parent folder.

Important files: `check-migrations.mjs` (migration numbers unique and in order, and no migration that already ran is changed), `staging-access.mjs` (reads staging's Access sign-in settings from the Cloudflare account for the deploy).

Navigation: Parent [scripts index](../INDEX.md).

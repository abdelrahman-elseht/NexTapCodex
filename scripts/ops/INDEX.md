# Ops scripts

Purpose: One-off and occasional changes to the Cloudflare zone `nextap.services`, each run by its own GitHub workflow in the `staging` environment.

Boundary: Zone, DNS, R2 custom domain, Worker route, cache and WAF rules, and the cache purge token; builds and deploys stay in the parent folder, the release pipeline in `../release/`.

Important files: `move-domain-dns.mjs` (put the zone on Cloudflare with the records Hostinger serves; `.github/workflows/move-domain-dns.yml`), `staging-hostname.mjs` (staging's public hostname `staging.nextap.services`: modes `status` and `add`, creates only what is missing; `.github/workflows/staging-hostname.yml`, unit-tested in `tests/unit/staging-hostname.test.ts`; guide and rollback in `infra/cloudflare/STAGING.md`).

Navigation: Parent [scripts index](../INDEX.md).

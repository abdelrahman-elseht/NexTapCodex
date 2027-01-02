# Ops scripts

Purpose: One-off and occasional changes to the Cloudflare zone `nextap.services`, each run by its own GitHub workflow in the `staging` environment, and the staging deploy's Telegram bot step.

Boundary: Zone, DNS, R2 custom domain, Worker route, cache and WAF rules, the cache purge token, and the staging bot's secrets and webhook; builds and deploys stay in the parent folder, the release pipeline in `../release/`.

Important files: `move-domain-dns.mjs` (put the zone on Cloudflare with the records Hostinger serves; `.github/workflows/move-domain-dns.yml`), `staging-hostname.mjs` (staging's public hostname `staging.nextap.services`: modes `status` and `add`, creates only what is missing; `.github/workflows/staging-hostname.yml`, unit-tested in `tests/unit/staging-hostname.test.ts`; guide and rollback in `infra/cloudflare/STAGING.md`), `staging-telegram.mjs` (the staging deploy's last step: with `STAGING_TELEGRAM_BOT_TOKEN` it stores the bot's secrets on both staging Workers, registers the webhook and checks it; unit-tested in `tests/unit/staging-telegram.test.ts`).

Navigation: Parent [scripts index](../INDEX.md).

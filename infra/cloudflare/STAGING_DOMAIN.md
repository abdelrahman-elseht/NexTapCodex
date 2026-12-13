# Staging on the NexTap domain (Phase 3 task 6)

Staging needs its own host on the NexTap domain so the cache rules can be tested and Cloudflare can report a cache hit rate; a workers.dev address cannot. The production host is not touched here: moving production traffic is deferred to the domain switch ([rebuild plan](../../docs/REBUILD_EXECUTION_PLAN.md), Phase 3).

Status 2026-12-13: the Cloudflare account has no zone yet. Everything below runs by itself once the domain is active on Cloudflare and `STAGING_PUBLIC_HOST` is set.

## Owner steps

1. **Add the domain to Cloudflare.** Dashboard > **Add a domain** (Websites > Add a site on older screens) > type the domain > **Free** plan. Keep "Quick scan for DNS records" on, then check the list against the registrar's current DNS: keep every record you use today, above all any `MX`, `TXT` (SPF, DKIM, DMARC, site verifications) and the records of the live site. Cloudflare then shows two nameservers, such as `xxx.ns.cloudflare.com`.
2. **Turn DNSSEC off at the registrar first**, if it is on. Leaving it on while the nameservers change can take the domain offline. It can be turned on again later from Cloudflare (DNS > Settings > DNSSEC), which gives the DS record to add back at the registrar.
3. **Change the nameservers at the registrar** to the two Cloudflare names, replacing all the old ones. The exact screen depends on the registrar.
4. **Wait for "Active".** Cloudflare emails when the zone is active; it is usually within an hour and can take up to a day. Nothing breaks in the meantime, because staging stays on workers.dev until then.
5. **Tell the build the host.** GitHub > Settings > Secrets and variables > Actions > Variables > `STAGING_PUBLIC_HOST` = `staging.<domain>` (it must start with `staging`). The next staging deploy does the rest.

## What the deploy does then

`scripts/ops/staging-domain.mjs`, from `.github/workflows/staging.yml`. Each step is safe to run again and touches only this one host and `nextap-staging-*` resources; other rules on the zone are kept.

- **Before the build (`--zone`):** finds the zone and stops quietly while it is not active; serves `nextap-staging-app-public-output` on the host as an R2 custom domain (TLS 1.2 at least); adds the cache rule (Cache Everything on the host except `/api/*`, edge and browser cache times from the origin, query string ignored in the cache key); adds a firewall rule that blocks every path but `/b/`, `/media/`, `/catalogs/`, `/profile-assets/`, `/publications/*/wifi-qr/`, `/sw.js` and `/api/`; turns on Tiered Cache with Smart topology. Then the build sets `PUBLIC_PROFILE_ORIGIN=https://<host>` and `CACHE_PURGE_ZONE_ID` on both Workers.
- **After the deploy (`--worker`):** routes `<host>/api/*` to `nextap-staging-staff`; makes a token that may only purge this zone's cache (`nextap-staging-cache-purge`) and stores it as `CACHE_PURGE_API_TOKEN` on both Workers, once. Its value is never printed.
- **Health:** in staging and production `/health` reports `publicHost: "error"` and answers 503 until the origin is off workers.dev and the zone and purge key are set.

The deploy token needs, beyond Workers and D1: Account R2 Edit, Zone Cache Rules Edit, Zone WAF Edit, Zone Settings Edit (tiered cache), Zone Workers Routes Edit, and API Tokens Edit to make the purge token. Without the last one the step stops and says so; then make a token with only Zone > Cache Purge on this zone and store it as `CACHE_PURGE_API_TOKEN` on both staging Workers.

The daily cache and cost check reads the hit rate once the repository variables `PUBLIC_HOST` (the staging host) and `PUBLIC_ZONE_ID` (the zone id, on the zone's Overview page) and the analytics token are set (Phase 3 task 7).

## Checks once it is live

- `curl -sI https://<host>/b/<slug>` twice: the second answer has `cf-cache-status: HIT`. With `?utm_source=x` it is still a `HIT`.
- `curl -sI https://<host>/publications/` answers 403 (firewall rule).
- Publish an edit in the owner app: the page shows the change within seconds (purge by URL), not after the hour the edge keeps it.
- `https://<host>/health` is not served on the guest host (blocked); the staff Worker's `/health` on workers.dev shows `publicHost: "ok"`.

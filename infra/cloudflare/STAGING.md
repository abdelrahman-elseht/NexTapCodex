# Staging (real sign-in, own data)

Prepared 2026-12-13 for Phase 3. **First set up on 2026-12-13** from the demo branch with the demo token (owner's go-ahead): staging's database, storage, cache, both Workers and the Access apps exist. Automatic deploys are not on yet: they wait for the `staging` branch and its GitHub environment (Phase 3 task 1 in [the rebuild plan](../../docs/REBUILD_EXECUTION_PLAN.md)). It is separate from the public demo ([PUBLIC_DEMO.md](PUBLIC_DEMO.md)), which stays open and unchanged, and from production, which is not created.

**Changes decided 2026-12-13 (cost plan, not built yet).** Owners will sign in with a one-time code the app emails them, not through Cloudflare Access: Access is free for 50 users, and 500 owners would cost about $3,500 a month in seats. Access stays for NexTap staff only. Until that change is built, the code below still expects the owner Access app, so steps 4 and 5 describe the target and say what changes. The plan also adds an order-check Durable Object, an Analytics Engine dataset for the own tap counter, nightly totals and cleanup crons, error-only logs and a staging hostname on the NexTap domain. Phase 3 in [the rebuild plan](../../docs/REBUILD_EXECUTION_PLAN.md) lists what staging must prove.

## What runs

| Worker | Serves | Sign-in |
|---|---|---|
| `nextap-staging-staff` | staff app, customer pages (`/b/<slug>`), media, pager and loyalty calls | Cloudflare Access app "NexTap staging staff" (staff only) |
| `nextap-staging-owner` | owner app (`/owner/`) | one-time code emailed by the app to the invited owner (planned; today an Access app "NexTap staging owners") |

Both use staging's own resources and nothing else: D1 `nextap-staging-app`, R2 `nextap-staging-app-public-output` and `nextap-staging-app-private-media`, KV `nextap-staging-app-cache`. With the cost plan they also get the order-check Durable Object class (SQLite storage, declared in each Worker's migrations) and an Analytics Engine dataset for guest taps, both with `nextap-staging-` names. The staff Worker owns the Durable Object class in its migrations; the owner Worker binds to it by the staff Worker's script name and deploys after it, so both use one store; the staff Worker runs the nightly totals and cleanup crons, and invocation logs are off with errors kept. The Phase 1 resources named `nextap-staging-core`, `nextap-staging-public` and `nextap-staging-slug-cache` ([PHASE_1_ENVIRONMENTS.md](PHASE_1_ENVIRONMENTS.md)) are left as they are.

- Front door: `workers/phase1-foundation/src/app-host.ts`. It answers only with `APP_ENV` `staging` (or `production`), `LOCAL_TEST_AUTH` off and `HOSTED_APP` set, drops any test identity a visitor sends and adds none. Every staff and owner call is checked against the Access token by the app itself (`security/identity.ts`), so a request that skips Access still gets 401.
- Build: `scripts/build-staging-hosted.mjs` writes each Worker's files and `wrangler.json` under `.wrangler/staging-hosted/`. It stops on any name that is not `nextap-staging-*`, on any demo or local test setting, and on any secret written into the config. Only the staff Worker runs the crons.
- Secrets: `scripts/staging-secrets.mjs` makes the pager push keys, the invitation key and the loyalty phone key once, stores them as Worker secrets on both Workers and keeps them on later deploys. No value is printed or committed. If only one Worker holds a key it stops rather than replace it.
- Deploy: `.github/workflows/staging.yml` on each push to `claude/project-thread-yl8kz5`, only when the repository variable `STAGING_ENABLED` is `yes`. It builds the apps, finds or creates the staging resources, applies the migrations (no demo data), deploys both Workers and sets the secrets.

## Setup steps (owner, each needs your yes)

1. **Cloudflare API tokens.** My Profile > API Tokens > Create Token, template **Edit Cloudflare Workers**, add **Account > D1 > Edit**, limit it to this account. A separate token from the demo's is safer, because it can be deleted on its own. With the cost plan, make two more small tokens: one with only **Account Analytics: Read** and **Zone Analytics: Read** (nightly tap totals and the daily cache and cost check), and one with only **Zone > Cache Purge** on the NexTap zone (publishing clears a café's pages).
2. **GitHub.** Settings > Environments > New environment `nextap-staging`, with secrets `STAGING_CLOUDFLARE_API_TOKEN` and `STAGING_CLOUDFLARE_ACCOUNT_ID`. Then Settings > Secrets and variables > Actions > Variables > `STAGING_ENABLED` = `yes`.
3. **First deploy, locked.** Push to the branch, or re-run the latest Staging run. It creates the four staging resources, both Workers and their secrets. Until step 5 every staff and owner call answers 401; customer pages work.
4. **Sign-in (Cloudflare Access).** Zero Trust needs a team (free for up to 50 users); its domain is `<team>.cloudflareaccess.com`.
   - Staff: Workers & Pages > `nextap-staging-staff` > Settings > Domains & Routes > workers.dev > **Enable Cloudflare Access**. In Zero Trust > Access > Applications, set its policy to Allow the NexTap staff emails only. Add Bypass (Everyone) for the public paths on the same domain: `/b/*`, `/api/*`, `/media/*`, `/publications/*`, `/catalogs/*`, `/profile-assets/*`, `/health`. Copy the app's **Application Audience (AUD) Tag**.
   - Owners: **no Access app** once the cost plan's sign-in is built; the app emails the invited owner a one-time code and checks it itself. Until then the code needs the old setup: the same on `nextap-staging-owner`, login method One-time PIN, policy Allow everyone with an email, and its own AUD tag.
5. **Access settings in GitHub.** In the `nextap-staging` environment add variables `STAGING_ACCESS_ISSUER` (`https://<team>.cloudflareaccess.com`) and `STAGING_STAFF_ACCESS_AUD`, then re-run the latest Staging run. `STAGING_OWNER_ACCESS_AUD` is needed only until owner sign-in by emailed code is built.
6. **First staff administrator.** Sign in at `https://nextap-staging-staff.<subdomain>.workers.dev/` (`<subdomain>` is on the Workers & Pages overview), open `/cdn-cgi/access/get-identity` on the same address and copy `user_uuid`. Then, with the token in your shell: `npx wrangler d1 execute nextap-staging-app --remote --config .wrangler/staging-hosted/staff/wrangler.json --command "INSERT INTO staff_identities (subject, role, active, created_at, updated_at) VALUES ('<user_uuid>', 'administrator', 1, datetime('now'), datetime('now'))"`. Other staff are added the same way with their own role; after that, roles and deactivation are managed in the staff app's Staff access screen.
7. **Email (invitations and owner sign-in codes).** Add secret `STAGING_RESEND_API_KEY` and variable `STAGING_RESEND_FROM` (an address on a domain verified in Resend). Without them owner invitations are recorded and can be sent again later, but no email goes out. Once owners sign in by emailed code this step is required, not optional, and invitations and codes both use Resend. The sending domain needs SPF, DKIM and DMARC records.
8. **Staging hostname (with the cost plan).** Put a staging hostname on the NexTap domain (not the production hostname), with the same cache rule as production: Cache Everything with origin cache times, query string ignored in the cache key except for `/api/*`, and Smart Tiered Cache on. Set it as `PUBLIC_HOST` and its zone as `PUBLIC_ZONE_ID` for the daily cache and cost check. The workers.dev address cannot show the cache hit rate.

Optional secrets `STAGING_VAPID_PUBLIC_KEY`, `STAGING_VAPID_PRIVATE_KEY`, `STAGING_VAPID_SUBJECT`, `STAGING_INVITATION_TOKEN_ENCRYPTION_KEY` and `STAGING_LOYALTY_PHONE_KEY` replace the made keys; a new loyalty phone key cuts every guest's card off from its count, so set it only before real use.

## Switching it off

Set `STAGING_ENABLED` to anything else (deploys stop), then delete the two Workers, the D1, KV and R2 resources named above, the two Access apps and the token.

## Local check

`npm run build:apps`, `node scripts/build-staging-hosted.mjs`, `node scripts/build-staging-hosted.mjs --migrate --local`, then `npx wrangler dev --local --config .wrangler/staging-hosted/staff/wrangler.json`. `/health` answers `"environment":"staging"`, and every staff call answers 401, test headers included, because there is no Access token locally.

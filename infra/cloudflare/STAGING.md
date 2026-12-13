# Staging (real sign-in, own data)

Prepared 2026-12-13 for Phase 3; **not set up yet**. Nothing on Cloudflare or GitHub exists for it until the owner does the steps below. It is separate from the public demo ([PUBLIC_DEMO.md](PUBLIC_DEMO.md)), which stays open and unchanged, and from production, which is not created.

## What runs

| Worker | Serves | Sign-in |
|---|---|---|
| `nextap-staging-staff` | staff app, customer pages (`/b/<slug>`), media, pager and loyalty calls | Cloudflare Access app "NexTap staging staff" (staff only) |
| `nextap-staging-owner` | owner app (`/owner/`) | Cloudflare Access app "NexTap staging owners" (invited owners) |

Both use staging's own resources and nothing else: D1 `nextap-staging-app`, R2 `nextap-staging-app-public-output` and `nextap-staging-app-private-media`, KV `nextap-staging-app-cache`. The Phase 1 resources named `nextap-staging-core`, `nextap-staging-public` and `nextap-staging-slug-cache` ([PHASE_1_ENVIRONMENTS.md](PHASE_1_ENVIRONMENTS.md)) are left as they are.

- Front door: `workers/phase1-foundation/src/app-host.ts`. It answers only with `APP_ENV` `staging` (or `production`), `LOCAL_TEST_AUTH` off and `HOSTED_APP` set, drops any test identity a visitor sends and adds none. Every staff and owner call is checked against the Access token by the app itself (`security/identity.ts`), so a request that skips Access still gets 401.
- Build: `scripts/build-staging-hosted.mjs` writes each Worker's files and `wrangler.json` under `.wrangler/staging-hosted/`. It stops on any name that is not `nextap-staging-*`, on any demo or local test setting, and on any secret written into the config. Only the staff Worker runs the crons.
- Secrets: `scripts/staging-secrets.mjs` makes the pager push keys, the invitation key and the loyalty phone key once, stores them as Worker secrets on both Workers and keeps them on later deploys. No value is printed or committed. If only one Worker holds a key it stops rather than replace it.
- Deploy: `.github/workflows/staging.yml` on each push to `claude/project-thread-yl8kz5`, only when the repository variable `STAGING_ENABLED` is `yes`. It builds the apps, finds or creates the staging resources, applies the migrations (no demo data), deploys both Workers and sets the secrets.

## Setup steps (owner, each needs your yes)

1. **Cloudflare API token.** My Profile > API Tokens > Create Token, template **Edit Cloudflare Workers**, add **Account > D1 > Edit**, limit it to this account. A separate token from the demo's is safer, because it can be deleted on its own.
2. **GitHub.** Settings > Environments > New environment `nextap-staging`, with secrets `STAGING_CLOUDFLARE_API_TOKEN` and `STAGING_CLOUDFLARE_ACCOUNT_ID`. Then Settings > Secrets and variables > Actions > Variables > `STAGING_ENABLED` = `yes`.
3. **First deploy, locked.** Push to the branch, or re-run the latest Staging run. It creates the four staging resources, both Workers and their secrets. Until step 5 every staff and owner call answers 401; customer pages work.
4. **Sign-in (Cloudflare Access).** Zero Trust needs a team (free for up to 50 users); its domain is `<team>.cloudflareaccess.com`.
   - Staff: Workers & Pages > `nextap-staging-staff` > Settings > Domains & Routes > workers.dev > **Enable Cloudflare Access**. In Zero Trust > Access > Applications, set its policy to Allow the NexTap staff emails only. Add Bypass (Everyone) for the public paths on the same domain: `/b/*`, `/api/*`, `/media/*`, `/publications/*`, `/catalogs/*`, `/profile-assets/*`, `/health`. Copy the app's **Application Audience (AUD) Tag**.
   - Owners: the same on `nextap-staging-owner`, login method One-time PIN, policy Allow everyone with an email (the app itself only lets invited owners into a business). Copy its AUD tag; it differs from the staff one.
5. **Access settings in GitHub.** In the `nextap-staging` environment add variables `STAGING_ACCESS_ISSUER` (`https://<team>.cloudflareaccess.com`), `STAGING_STAFF_ACCESS_AUD` and `STAGING_OWNER_ACCESS_AUD`, then re-run the latest Staging run.
6. **First staff administrator.** Sign in at `https://nextap-staging-staff.<subdomain>.workers.dev/` (`<subdomain>` is on the Workers & Pages overview), open `/cdn-cgi/access/get-identity` on the same address and copy `user_uuid`. Then, with the token in your shell: `npx wrangler d1 execute nextap-staging-app --remote --config .wrangler/staging-hosted/staff/wrangler.json --command "INSERT INTO staff_identities (subject, role, active, created_at, updated_at) VALUES ('<user_uuid>', 'administrator', 1, datetime('now'), datetime('now'))"`. Other staff are added the same way with their own role; after that, roles and deactivation are managed in the staff app's Staff access screen.
7. **Optional: invitation emails.** Add secret `STAGING_RESEND_API_KEY` and variable `STAGING_RESEND_FROM` (an address on a domain verified in Resend). Without them owner invitations are recorded and can be sent again later, but no email goes out.

Optional secrets `STAGING_VAPID_PUBLIC_KEY`, `STAGING_VAPID_PRIVATE_KEY`, `STAGING_VAPID_SUBJECT`, `STAGING_INVITATION_TOKEN_ENCRYPTION_KEY` and `STAGING_LOYALTY_PHONE_KEY` replace the made keys; a new loyalty phone key cuts every guest's card off from its count, so set it only before real use.

## Switching it off

Set `STAGING_ENABLED` to anything else (deploys stop), then delete the two Workers, the D1, KV and R2 resources named above, the two Access apps and the token.

## Local check

`npm run build:apps`, `node scripts/build-staging-hosted.mjs`, `node scripts/build-staging-hosted.mjs --migrate --local`, then `npx wrangler dev --local --config .wrangler/staging-hosted/staff/wrangler.json`. `/health` answers `"environment":"staging"`, and every staff call answers 401, test headers included, because there is no Access token locally.

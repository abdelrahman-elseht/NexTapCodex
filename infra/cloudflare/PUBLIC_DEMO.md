# Public demo (open, no sign-in)

Owner decision 2026-12-12: a public demo link that anyone can open with no sign-in, for the customer page, the owner app and the staff app, updated on every push to `claude/project-thread-yl8kz5`. It replaces the PC tunnels for testing. It is a demo, not staging for a release: it runs the local test mode on demo data only.

## What runs

| Worker | Serves | Acts as |
|---|---|---|
| `nextap-public-demo-staff` | staff app, customer page (`/local/preview/site`, `/local/live/b/synthetic-profile`) | staff `test-admin` |
| `nextap-public-demo-owner` | owner app (`/owner/`), customer page | owner `local-browser-owner` (`owner@example.test`) |

Both use the demo's own resources and nothing else: D1 `nextap-public-demo`, R2 `nextap-public-demo-public-output` and `nextap-public-demo-private-media`, KV `nextap-public-demo-cache`. They have no crons, no mail keys (invitation emails are never sent), no cache-purge token, no GA4 and no pager push keys.

- Front door: `workers/phase1-foundation/src/demo-host.ts`. It refuses to answer unless the Worker is in local test mode with `DEMO_APP` set, drops any test identity a visitor sends and adds the app's fixed one, so the demo can only act as those two identities.
- Build: `scripts/build-demo-hosted.mjs` writes each Worker's files and `wrangler.json` under `.wrangler/demo-hosted/`, and stops if any resource name is not `nextap-public-demo*` or a mail, purge or cron setting appears.
- Deploy: `.github/workflows/public-demo.yml` on each push: build the apps, find or create the demo resources, apply migrations and the demo seed (`tests/fixtures/phase1-d1/seed.sql`, `tests/fixtures/public-demo/owner-link.sql`), deploy both Workers. Data is kept between pushes; **Run workflow** with *reset* ticked empties the demo database and loads the demo data again.

## One-time setup (owner)

1. Cloudflare: **My Profile > API Tokens > Create Token**, template **Edit Cloudflare Workers**, add the permission **Account > D1 > Edit**, limit it to this account. Copy the token.
2. Cloudflare: copy the **Account ID** (Workers & Pages overview, right side).
3. GitHub repository: **Settings > Secrets and variables > Actions > New repository secret**: `DEMO_CLOUDFLARE_API_TOKEN` (the token) and `DEMO_CLOUDFLARE_ACCOUNT_ID` (the account id).
4. GitHub: **Actions > Public demo > Run workflow** on the branch (or push). The first run creates the four demo resources.
5. Links, with `<sub>` your workers.dev subdomain (Workers & Pages overview): `https://nextap-public-demo-staff.<sub>.workers.dev/` (staff), `.../local/preview/site` (customer page), `https://nextap-public-demo-owner.<sub>.workers.dev/owner/` (owner).

Without the two secrets every run stops at its first step and changes nothing.

## Risks of an open demo

- Anyone with a link can act as the demo owner and as a staff administrator: edit, publish, delete, invite (no email goes out) and upload photos. Use demo content only; reset when it gets messy.
- Uploaded photos and published pages are served from the demo Worker's address on your account, so a stranger could put their own pictures there. The links are not listed anywhere, but anyone can share them.
- Requests count against the account's Workers, D1 and R2 usage. Delete the two Workers (or remove the secrets) to switch the demo off.
- The token can edit Workers, D1, KV and R2 across the account. The workflow only names demo resources, but keep the token in GitHub secrets only, and delete it if the demo is no longer needed.

## Local check

`npm run build:apps`, `node scripts/build-demo-hosted.mjs`, `node scripts/build-demo-hosted.mjs --data reset --local`, then `npx wrangler dev --local --config .wrangler/demo-hosted/staff/wrangler.json` (and the owner config with `--persist-to` the staff config's `.wrangler/state`).

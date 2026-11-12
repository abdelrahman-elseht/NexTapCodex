# Migration Credential Readiness

This checklist is for migration tooling only. Store values in ignored local files or provider secret stores. Do not place privileged values in `.env.local`, `NEXT_PUBLIC_*`, source control, chat, screenshots, or logs. `.env.migration.example` lists the expected local variable names; Cloudflare account credentials remain in `.env.cloudflare.local`.

## Required Before Migration Work

### Current Verification Status

- Cloudflare API token: active (`200`) and can read the account, Workers, KV, R2, D1, Access apps, routes, and DNS. A disposable KV namespace create/write/delete test passed. Other write scopes remain unverified. Public DNS still delegates to Hostinger (`aster.dns-parking.com`, `helios.dns-parking.com`).
- Supabase: the scoped PAT lists both expected projects; both database URLs passed a read-only `SELECT 1`; both Secret API keys can list the private `business-media` bucket in their respective projects.
- Hostinger API token: read-only domain inventory request returned `200` and listed `nextap.services`. Nameserver write access has not been tested; no DNS or nameserver changes were made.
- Vercel: the connected MCP is authenticated as the NexTap account and can read the `nextap` project, team, and deployment history including a Ready deployment. A separate Vercel token is not required for current inspection or preparation; only create one if a later CLI/CI operation requires it or the connected MCP lacks a necessary permission.
- GitHub: `gh` is authenticated as `abdelrahman-elseht` with `repo` and `workflow` scopes. No separate `GITHUB_TOKEN` is needed for current source/CI work.

Do not treat a non-empty line in an example or local env file as proof that its credential works. Verify provider access with an authenticated read-only request and report only the HTTP/result status, never the credential value.

### Cloudflare

The current token is active and has read access to the configured account, `nextap.services` zone, Worker scripts/routes, R2, D1, and KV. Write access has not been verified. The staging routing proof requires a token scoped to the NexTap account and this zone with:

- Account: Workers Scripts Edit, Workers KV Storage Edit, Workers R2 Storage Edit, and D1 Edit.
- Zone: Workers Routes Edit, DNS Edit, and Cache Purge: Purge.
- Account: Access: Apps and Policies Edit before creating the staging staff gate.

These are the write scopes needed to provision the staging runtime and validate routes. Update the token now so implementation does not stop at resource creation; production DNS and customer-facing routes remain behind their PRD approval gates.

Create or update a token at [Cloudflare API Tokens](https://dash.cloudflare.com/profile/api-tokens). Limit its resources to the NexTap account and `nextap.services` zone. Keep the API token in `.env.cloudflare.local`; no value is required in `.env.migration.local`.

The token's active status and read access to account, zone, Worker routes/scripts, R2, D1, Access, DNS, and KV endpoints are confirmed. A temporary KV namespace and value were created and deleted successfully, verifying KV write permission. Worker script, R2, D1, Access, route, DNS, and cache-purge write scopes have not been tested; test those only against disposable staging resources when required. Do not infer their write access from successful GET requests.

### Hostinger Registrar and Current DNS

Hostinger is currently authoritative for `nextap.services` (`aster.dns-parking.com` and `helios.dns-parking.com`). Cloudflare cannot serve as the authoritative DNS provider until the registrar nameservers are changed. The later approved cutover therefore requires an authenticated Hostinger hPanel session with permission to manage the domain's nameservers, plus access to the account's 2FA method if enabled. Start at [Hostinger hPanel](https://hpanel.hostinger.com/).

Hostinger's [official API documentation](https://developers.hostinger.com/) exposes an API token flow and an endpoint for updating domain nameservers. The saved token was accepted by the domain inventory API and `nextap.services` was visible. Nameserver write access is not verified. Create a token at [hPanel API](https://hpanel.hostinger.com/profile/api), label it `Nextap migration`, set an expiry, and select only domain/DNS permissions if hPanel offers granular permissions. Official docs state tokens inherit the creating user's permissions, so treat this token as privileged; do not create it from an over-privileged account or use it for unrelated operations. Store it as `HOSTINGER_API_TOKEN` in `.env.migration.local`. Hostinger passwords, recovery codes, and 2FA codes must never be put in `.env` or sent in chat.

The token is for the later, explicitly gated cutover only. Before changing nameservers, capture and verify the complete live DNS zone, especially mail, verification, and service records; recreate required records in Cloudflare and verify them. Do not change nameservers during credential setup or the audit.

### Supabase Source

The repository identifies Staging project `flkakuysakgwfoemgbwn` and Production project `jezpobjlfvihikplxrta`. Confirm these are the current source projects before exporting.

1. Create a scoped [Supabase Personal Access Token](https://supabase.com/dashboard/account/tokens), restricted to these projects. Grant Project Settings Read, API Keys Read, and API Key Secrets Read so the CLI can link and inspect project configuration. Set it as `SUPABASE_ACCESS_TOKEN`.
2. From Staging [Database settings](https://supabase.com/dashboard/project/flkakuysakgwfoemgbwn/settings/database) and Production [Database settings](https://supabase.com/dashboard/project/jezpobjlfvihikplxrta/settings/database), copy each direct PostgreSQL connection string into `SUPABASE_DB_URL_STAGING` and `SUPABASE_DB_URL_PRODUCTION`. Use the project database role with enough read access to export the application schema, Auth identity mapping, and Storage metadata; a limited role is fine only after those grants are confirmed. These URLs are highly privileged and must only be used for source export and read-only verification.
3. The repository defines the `business-media` bucket as private, so the migration needs each project's server-only Secret API key from Staging [API Keys](https://supabase.com/dashboard/project/flkakuysakgwfoemgbwn/settings/api-keys/) and Production [API Keys](https://supabase.com/dashboard/project/jezpobjlfvihikplxrta/settings/api-keys/). Store them as `SUPABASE_SECRET_KEY_STAGING` / `SUPABASE_SECRET_KEY_PRODUCTION` for the one-time private object export. These keys bypass RLS; never use them in the Next.js runtime or browser.

The public publishable keys in `.env.example` are not sufficient for database dumps or private Storage migration. No Supabase write is part of credential verification or source export.

## Rollback Inspection

The connected Vercel MCP currently reads NexTap team `team_j1AHLbF49M6Ob2sm2QBz7sA5`, project `prj_XZKEV6TOqxSy9Hqiw43gZtdz5dZQ` (`nextap`), and deployment history. No Vercel secret needs to be added to `.env.migration.local` for inspection and preparation. If a future operation requires the CLI or CI, or the connected MCP lacks a needed permission, create a [Vercel access token](https://vercel.com/account/tokens) with only the necessary project/team permissions and then set `VERCEL_TOKEN`; do not grant deployment or domain write access in advance.

Vercel write access is not required for the initial routing proof or to preserve the current origin. Request additional project/domain permissions only if a later approved step requires changing Vercel configuration.

## Optional Automation Credentials

`GITHUB_TOKEN` is not required for local implementation or direct Cloudflare deployment; the existing `gh` login already has repository and workflow scopes. If that login expires, authenticate with `gh auth login`. For automation that specifically needs a token, create a [fine-grained GitHub token](https://github.com/settings/personal-access-tokens/new) scoped to `abdelrahman-elseht/NexTapCodex` and grant only the repository permissions needed for the workflow. Prefer GitHub Actions secrets for deployed credentials instead of storing them in local files.

Cloudflare Access can use email one-time PIN for the small internal team, which requires no separate OAuth client secret. Create the staging Access application after the staging admin hostname is routed; record its generated audience in `CLOUDFLARE_ACCESS_AUD`. The production application uses `admin.nextap.services` and is created at the production phase gate. `CLOUDFLARE_ACCESS_AUD` is generated configuration, not a credential to fetch now.

## Safe Local Setup

Copy the non-secret template, then fill the ignored local file without printing values. The current Vercel MCP session already covers Vercel inspection, so leave the Vercel variables blank unless a specific CLI/CI operation later requires them:

```sh
cp .env.migration.example .env.migration.local
```

Confirm required variable names and Git ignore status without showing values. Never run `cat` on a populated secret file or put a literal token in a shell command where it may enter shell history. Keep Cloudflare, Supabase, and Vercel credentials separate by provider and load them only for the specific CLI operation that needs them. Hostinger authentication stays in the provider's browser session and is not stored locally.

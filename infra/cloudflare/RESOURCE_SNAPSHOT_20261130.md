# Cloudflare resource inventory snapshot — 2026-11-30

Read-only inventory through the authenticated Cloudflare API connection. This is evidence of names visible at the capture date. It is not proof that every resource is deployed, production-safe, billable/healthy, currently in use, or available for deletion. Re-query the account before provisioning, cleanup, or binding changes.

## D1 databases

- `nextap-dev-core`
- `nextap-staging-core`
- `nextap-phase45-stage-20261127b`
- `nextap-phase45-clean-20261127-db`
- `nextap-phase45-acceptance-20261120-1552-bc4f-db`
- `nextap-phase4-scratch-20261119`
- `nextap-p2-scratch-20261116-34a1f3`

## R2 buckets

- `app-name-opennext-cache`
- `nextap`
- `nextap-dev-public`
- `nextap-staging-public`
- `nextap-staging-private`
- `nextap-phase0-media`
- `nextap-phase4-scratch-public-20261119`
- `nextap-phase4-scratch-private-20261119`
- `nextap-phase45-stage-20261127b-public`
- `nextap-phase45-stage-20261127b-private`
- `nextap-phase45-clean-20261127-public`
- `nextap-phase45-clean-20261127-private`
- `nextap-phase45-acceptance-20261120-1552-bc4f-public`
- `nextap-phase45-acceptance-20261120-1552-bc4f-private`
- `nextap-recovery-backup-20261114-7f3a`

## Workers and Pages projects

Worker scripts visible in the account included `nextap-phase1-runtime-development`, `nextap-phase1-runtime-smoke-staging`, `nextap-phase2-admin-staging`, `nextap-owner-staging`, `nextap-phase45-stage-20261127b-admin`, `nextap-phase45-stage-20261127b-owner`, and scratch/acceptance Workers.

Pages projects visible included `nextap-phase3-staging`, `nextap-phase45-stage-20261127b`, `nextap-phase45-clean-20261127`, `nextap-phase45-acceptance-20261120-1552-bc4f`, `nextap-phase0-proof-20261113`, and `nextap-phase0-menu-20261113`.

KV namespaces, Access apps/policies, domain bindings, and service token write permissions were not included in this read-only list. Inventory them before choosing bindings. Preserve useful existing staging resources where their data, ownership, configuration, and state are verified. Do not clean up anything based on its scratch-like name alone.

## Access evidence

- Cloudflare MCP `whoami` and account listing succeeded.
- Read-only list requests succeeded for D1 databases, Worker scripts, R2 buckets, and Pages projects.
- Wrangler OAuth `whoami` succeeded for the intended Cloudflare account. It reports write scopes for Workers, D1, KV, Pages, and Secrets Store. R2 and Access writes must be verified when those resources are provisioned.
- No raw `CLOUDFLARE_API_TOKEN` or `CLOUDFLARE_API_KEY` was present in the interactive environment check. Wrangler OAuth is configured in the user's protected Wrangler configuration. Do not copy or expose that credential file.
- Wrangler reports billing:write absent. The current OAuth scope list also has no Workers R2 Storage Write, Access Apps and Policies Write, or Account API Tokens Write scope. Verify the authenticated Cloudflare plugin for each operation. If the owner must create an account token, the API requires Account API Tokens Write. No billing-plan operation is part of this rebuild task.

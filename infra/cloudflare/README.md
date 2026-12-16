# Cloudflare resource and environment reference

This directory preserves Cloudflare environment decisions and operating records. It contains no credentials. The repository currently has one local Wrangler Worker configuration at the root `wrangler.jsonc`, named `nextap-phase1-foundation-local`, with D1 (`DB`), R2 (`PUBLIC_OUTPUT`, `PRIVATE_MEDIA`), KV (`LOOKUP_CACHE`), and static assets (`ASSETS`) bindings for local use. These bindings and local-only identifiers describe configuration, not deployed Cloudflare resources or live account state.

## Resource and operational records

- [Public demo](PUBLIC_DEMO.md) is the open, no-sign-in demo of the customer page and the owner and staff apps (two Workers on demo-only resources, deployed from the branch by `.github/workflows/public-demo.yml`).
- [Phase 1 environments](PHASE_1_ENVIRONMENTS.md) records the intended development/staging resource names and bindings; it is not evidence that they are provisioned.
- [Access and authorization controls](PHASE_1_CONTROLS.md) records the Access/application authorization split and boundary conditions.
- [Operations](PHASE_1_OPERATIONS.md) records monitoring and on-call expectations.
- [Recovery](PHASE_1_RECOVERY.md) records backup/restore work and operational gaps.
- [D1 schema decisions](d1/SCHEMA_DECISIONS.md) and [schema review](d1/PHASE_1_SCHEMA_REVIEW.md) record owner-approved target data decisions.
- [Owner-service recovery](../../docs/runbooks/PHASE_4_5_OWNER_SERVICE_RECOVERY.md) is the operating runbook for owner identity, publication rollback, and recovery.

## Clean-rebuild direction

- Use Wrangler to run the target Worker code and the bindings in the root `wrangler.jsonc` locally. Staging/production Worker configurations and their bindings require separate future provisioning and verification; this local configuration does not establish those environments.
- Keep development, staging, and future production Workers, D1 databases, R2 buckets, KV namespaces, Access apps, and secrets isolated according to the PRD.
- Check the authenticated account before creating a resource. Reuse a verified existing resource where it matches the intended environment. Do not assume that this document proves a resource is currently deployed or healthy.
- Development, staging, and production resources remain future provisioning work. Follow the approved phase and deployment boundaries before creating or deploying them. No deployed Pages configuration or live Cloudflare resource state is asserted here. Supabase access and customer-data migration are follow-up work.
- Store generated Cloudflare API tokens in protected runtime/CI secret stores. Do not place tokens in this directory or include them in logs or reports.

## Local browser development

- Run `npm run dev:staff` to apply local migrations, insert the deterministic phase 1 test fixture, and start the shared local Worker on port 8789 plus staff Vite on 5173. It fails if either port is occupied instead of silently selecting a different port. Setup uses Wrangler's `--local` D1 commands only. The launcher enables test auth only through local Wrangler CLI overrides; the normal `npm run dev` Worker on 8787 remains fail-closed and separate. Then run `npm run dev:owner` in another terminal for owner Vite on 5174 against the same Worker and D1 database. Vite injects fixed staff or owner test headers only for these launcher processes.
- The local synthetic owner receives owner access to businesses created through the local staff test identity, including their pages. This provisioning is guarded by `APP_ENV=local`, `LOCAL_TEST_AUTH=true`, and the fixed `test-admin` staff subject; regular staff creation and production authorization behavior are unchanged. The isolated E2E harness uses its own unique `.wrangler/e2e/<run-id>` store.
- `npm run dev:owner-demo` is an explicit opt-in local demo. It applies migrations and only the owner demo fixture to `nextap-owner-demo` under `.wrangler/owner-demo`, starts a demo Worker on 8788, and starts owner Vite with a proxy to that Worker. The config binds a different database name and requires `LOCAL_OWNER_DEMO=1`, `APP_ENV=local`, and exact matching database/persist identifiers. The demo identity is fixed server-side; no request header or body selects its identity. This command never uses `--remote` and is not enabled by either normal local configuration or production builds.

## Guest page 404 on the production static host

Publication writes the not-available page (English and Arabic, inline CSS, under 2 KB compressed; source `workers/phase1-foundation/src/profile-ui/site/not-found-page.ts`) to `PUBLIC_OUTPUT` as `b/404.html` (`storeSharedStaticFiles`, so it is served at `https://<host>/b/404.html` and already passes the `/b/` allow-list). R2 itself answers a missing key with its own bare 404, and that is a Cloudflare setting, not code. Still to set up on the production host (not done, not verified against the dashboard):

- A Custom Error Rule (or the equivalent Cloudflare error-response setting) for status 404 on paths under `/b/` that returns the contents of `b/404.html` with status 404 and `content-type: text/html`.
- A missing `/b/<slug>/en` or `/b/<slug>/ar` redirects to `/b/<slug>` (302) in the local Worker and on staging (`guestMissResponse`). The static host cannot read the slug in an error response, so there the visitor gets the 404 page until a redirect rule for `/b/*/en` and `/b/*/ar` on 404 exists. The guest page only links to a second-language address when it is published.

## Primary contract

The [Landing Delivery and Supabase Exit PRD](../../docs/specs/NEXTAP_LANDING_DELIVERY_AND_SUPABASE_EXIT_PRD.md) owns Cloudflare routing, immutable publication, data, security, performance, backup, recovery, migration, and cutover requirements. The [rebuild plan](../../docs/REBUILD_EXECUTION_PLAN.md) defines the current implementation sequence and deployment boundaries.

Production invitation delivery requires `OWNER_INVITATION_URL_TEMPLATE` (HTTPS with exactly one `{{token}}`), `INVITATION_TOKEN_ENCRYPTION_KEY`, `RESEND_API_KEY`, and `RESEND_FROM` in the deployment secret/configuration store. Local development uses dummy invitation preparation values; email delivery still requires a configured provider.

Optional `PUBLIC_PROFILE_ORIGIN` (an `https://` origin such as the public profile host) lets the owner publish response include a link to the live page (`{origin}/b/{slug}`). Without it, hosted environments omit the link; local development links to `/local/live/b/{slug}`.

Phase 3 pager runtime configuration requires Worker secrets `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, and `VAPID_SUBJECT`, plus rate-limit bindings `PAGER_IP_LIMITER`, `PAGER_PAGE_LIMITER`, and `PAGER_DEDUPE_LIMITER`. These are required names only; values and deployed configuration are not recorded here. Locally, `npm run dev:staff`, `dev:owner` and `dev:owner-demo` create a throwaway key pair in the gitignored `.dev.vars` when it has none (`scripts/local-pager-keys.mjs`); the owner demo config carries the same local rate-limit bindings.

Loyalty stamps need the Worker secret `LOYALTY_PHONE_KEY` (at least 32 random characters) outside local runs; it keys the hash of each guest's phone number. Without it, hosted loyalty routes answer `loyalty_not_configured`. Changing it later makes every existing card unreachable, so set it once. Local runs use a fixed demo key. The optional secret `LOYALTY_CARD_KEY` (at least 32 characters) signs guests' card links; when unset, `LOYALTY_PHONE_KEY` signs them. Setting or changing it switches every card link off (guests see their count again after their next order) without touching any card.

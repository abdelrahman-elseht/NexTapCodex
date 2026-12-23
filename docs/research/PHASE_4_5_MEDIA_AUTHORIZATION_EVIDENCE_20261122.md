# Phase 4.5 Media Authorization Evidence

**Date:** 2026-11-22<br>
**Scope:** Authenticated owner upload, private R2 preview, authorization, and page isolation.<br>
**Status:** Local implementation checks passed. Hosted upload and private-R2 acceptance remain unverified.

## Local Worker and D1 evidence

The owner media route validates the authenticated identity, active membership, service flag, page scope, module assignment, required media and module capabilities, and all expected revisions before writing. The metadata batch rechecks the current identity, membership, service flag, revisions, page, module assignment, and staff grants immediately before commit. New media rows record `owner_page_id`; preview requires an authorized page context and matches business plus page, while legacy rows with a null page remain readable by an authorized member of that business.

The focused command `npx vitest run tests/unit/phase4-5-owner-media-upload.test.ts tests/unit/phase4-5-owner-routes.test.ts tests/unit/phase4-5-owner-authorization.test.ts tests/unit/phase4-5-owner-access-jwt.test.ts` passed 4 files and 51 tests. Coverage includes a valid authorized upload to private R2, no-store response metadata, private/no-store preview headers and byte equality, wrong-business and wrong-page denial, staff preview denial, service-disabled and inactive identities, unassigned modules, stale revision fences, malformed/oversized image rejection before storage, idempotent replay, and R2 cleanup after D1 failure.

`npm run typecheck -- --pretty false` passed. Focused ESLint passed with zero errors and one warning in `tests/unit/phase4-5-owner-routes.test.ts:625` for an unused generic type parameter.

## Isolated runtime identity

`npx wrangler deploy --dry-run --config infra/cloudflare/phase4-5-owner-acceptance.wrangler.toml` completed without deploying. The config resolved to acceptance D1 `nextap-phase45-acceptance-20261120-1552-bc4f-db`, public R2 `nextap-phase45-acceptance-20261120-1552-bc4f-public`, private R2 `nextap-phase45-acceptance-20261120-1552-bc4f-private`, Images, and the Pages project `nextap-phase45-acceptance-20261120-1552-bc4f` with `APP_ENV=staging`.

Read-only account verification identified Cloudflare account `a401ce0eabf88b4042e48ba94180234b`; `wrangler r2 bucket info` reported the private acceptance bucket was created at `2026-11-20T15:54:14.541Z`, in `EEUR`, with 8 objects and 19.7 kB. `wrangler r2 bucket dev-url get` reported public access disabled and `wrangler r2 bucket domain list` reported no custom domains. These settings establish no public `r2.dev` URL or custom domain is attached. They do not prove anonymous object GET behavior, upload behavior, or hosted preview authorization.

## Browser and hosted status

The existing Windows Chrome CDP endpoint `127.0.0.1:9237` was unavailable. `/json/version` refused the connection and `chrome-devtools-axi pages` returned `BRIDGE_NOT_READY`. The available MCP browser had only a blank `about:blank` tab and no authenticated owner context. Repository Phase 4/4.5 E2E configurations use local static fixtures and mocked owner APIs, so they cannot exercise hosted D1 or R2.

The local command `npm run test:e2e -- --config e2e.phase4-owner.config.ts` was attempted. All four mobile/desktop test cases failed before launch because the cached Chromium binary could not load `libnspr4.so`, `libnss3.so`, and `libasound.so.2`. No system packages or project dependencies were installed. The UI upload adapter itself sends the selected Blob with `Content-Type`, `Idempotency-Key`, four revision headers, and page/module query scope; the obsolete `filePaths` adapter invocation is not present in the current owner UI.

No hosted upload, private object read, wrong-page read, anonymous read, policy change, deployment, or production operation was performed. Hosted browser evidence remains required to close the media portion of Part 8.

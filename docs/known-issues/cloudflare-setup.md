# Cloudflare Setup

## Delayed catalog repair can replace a newer publication pointer

- **Symptom:** A delayed reconciliation repair for an earlier catalog revision can overwrite the active `current.json` pointer created by a newer publication, leaving the public catalog on stale content.
- **Verified cause:** `repairCatalogReference` wrote the R2 `current.json` object unconditionally. If repair for revision 5 resumed after revision 6 had updated the pointer, the older repair could replace revision 6.
- **Solution:** Use ETag conditional writes when repairing the catalog reference so the delayed write cannot replace an object that changed after it was read.
- **Regression guard:** `tests/integration/phase1-catalog-artifact-publication.test.ts` delays the revision 5 repair until revision 6 updates the pointer, then verifies revision 5 cannot overwrite it. The focused test and typecheck passed in an isolated snapshot; final-candidate verification remains pending.

## Pages deployment lookup omits pagination metadata

- **Symptom:** Owner publication can report `pages_deployment_lookup_incomplete` while looking up a Pages deployment.
- **Verified cause:** Cloudflare's List Pages deployments contract allows `result_info` and its pagination fields to be omitted. A lookup that requires this metadata can reject an otherwise valid result page. The response body from the 2026-11-22 hosted failure was not captured, so this API-contract mismatch is a plausible cause of that specific incident, not a confirmed reconstruction.
- **Solution:** Accept absent pagination metadata, continue listing while pages are full, stop at the first short page, and validate any metadata Cloudflare does provide.
- **Regression guard:** `tests/unit/phase4-5-pages-promotion.test.ts` covers omitted metadata, pagination recovery, and contradictory page/count values.

## Owner publication recovery rejects generated media keys

- **Symptom:** A resumed owner publication returns HTTP 202 with `verified_preview_missing` after the initial isolate has ended, even though its active Pages publication is reachable.
- **Verified cause:** `parseManifestMedia` accepted only flat `public/media/{hash}.{extension}` keys. Generated derivatives use `public/media/{candidate}/{attempt}/{hash}-{width}.{extension}`, so recovery could not rebuild the active Pages project.
- **Solution:** Accept the generated scoped derivative key shape and optional width suffix when reconstructing renderer references from a verified publication manifest.
- **Regression guard:** `tests/unit/phase4-5-owner-publication.test.ts` rebuilds a migrated active publication with a scoped, width-suffixed media key after isolate restart and verifies the publication pointer/history remain intact.

## Staging backup objects are not visible through restore binding

- **Status:** Open; cause unknown.
- **Symptom and evidence:** Staging backup run `43753894745` succeeded at `2026-11-15 19:45 UTC` on an allowed nonproduction branch; dev was skipped. An isolated Wrangler `getPlatformProxy` metadata-only check found nonzero `SUCCESS.json`, `manifest.json`, and `database/data.sql` objects matching the run. The backup source verifies uploads by readback byte and hash checks. A separate restore worker, using another isolated remote binding, returned zero candidates for a prefix-specific list and zero objects for a full-bucket list. No backup object body or SQL was downloaded, no scratch D1 was created, and no restore was attempted. Prior R2 metrics showing an analytics snapshot of zero do not explain this discrepancy.
- **Solution:** Reconcile the exact account, bucket, and binding context used for backup and restore, then verify the generation can be listed and read through that same context before restoring into scratch.
- **Regression guard:** The Phase 1 recovery test must prove a non-empty staging generation can be listed and read through the restore binding before declaring recovery verified. See scheduled backup (`scripts/cloudflare/phase1-scheduled-backup.mjs`), D1 workflow (`scripts/cloudflare/phase1-d1-workflow.mjs`), and scheduled backup tests (`tests/unit/phase1-scheduled-backup.test.ts`).

## Batch-code migration fails with existing cards

- **Symptom:** Applying D1 migration `0006_card_batch_codes.sql` fails at transaction commit when `cards` already references rows in `card_batches`.
- **Verified cause:** Rebuilding the referenced parent table queues deferred foreign-key checks when the old table is dropped. The replacement table restores the same referenced IDs, but the queued checks must be forced before the migration transaction commits.
- **Solution:** Turn `PRAGMA defer_foreign_keys` off after replacing `card_batches`; SQLite validates the restored references before commit while retaining the same final schema.
- **Regression guard:** `tests/unit/phase2-supabase-map.test.ts` migrates a batch with a referencing card, checks both rows survive, verifies `PRAGMA foreign_key_check`, and confirms unique batch codes remain enforced.

## Staging importer could reconcile an unsafe package

- **Symptom:** The remote D1 loader could report a package reconciled despite mapper quarantine, or discover malformed rows after earlier tables had already been written.
- **Verified cause:** The loader did not bind the mapper report bytes to the manifest and did not validate every row against remote columns and non-null required/primary-key fields before its insert loop.
- **Solution:** The manifest now records the mapping-report byte count and SHA-256; the loader rejects any quarantine and unapproved deferral, accounts only for the approved Phase 3 artifact, authorization/receipt, and null-idempotency deferrals, and validates all rows before the first insert.
- **Regression guard:** `scripts/cloudflare/phase2-staging-d1.mjs` verifies the report and performs schema preflight before writes. `tests/unit/phase2-staging-d1.test.ts` covers tampered/quarantined reports, unknown deferrals and columns, and a null primary key in a later row, asserting no insert occurs.

## Approved mapping hash drift blocks staging loader

- **Symptom:** The staging loader rejects the mapper's current package even when its version and hash appear in the owner approval registry.
- **Verified cause:** A second hard-coded hash in the loader drifted from the mapping contract and the approval registry.
- **Solution:** Use the approval registry's version-and-hash match as the single import approval gate; do not duplicate mapping hashes in the loader.
- **Regression guard:** `tests/unit/phase2-staging-d1.test.ts` accepts the registered mapping and rejects a different hash before any remote call.

## Staging exporter corrupts nested JSON through COPY text escaping

- **Symptom:** Exporting a non-empty `page_sections` table fails JSONL validation although `psql` exits successfully; empty tables do not expose the failure.
- **Verified cause:** PostgreSQL's default `COPY TO STDOUT` text format applies its own backslash escaping to `row_to_json(... )::text`, so nested JSON string fields are no longer valid JSONL.
- **Solution:** Base64-encode each UTF-8 JSON row inside the query, remove PostgreSQL's base64 line wrapping, then validate and decode rows into canonical newline-terminated JSONL before counting or hashing bytes.
- **Regression guard:** `tests/unit/phase2-supabase-export.test.ts` covers quotes, backslashes, Unicode, and embedded newlines, plus generated projection SQL. A non-empty staging export of nested section JSON completed and its mapped package reconciled against staging D1.

## Phase 2 admin rejects valid three-character slugs

- **Symptom:** Creating a branch with a valid three-character slug such as `abc` returns `invalid_branch`.
- **Verified cause:** The Worker added an extra trailing alphanumeric requirement, which rejected valid three-character slugs. The legacy draft validator had the same bug relative to its existing create RPC (`supabase/migrations/20261014210855_admin_inventory_operations.sql`), which accepts 3-60 characters; the public route additionally accepts a one-character slug.
- **Solution:** Align the Worker with the public route pattern in `src/lib/business/public-publication.ts`, and align the legacy draft validator with its existing 3-60 character create RPC contract. Deploy the Worker fix only through the guarded staging admin path.
- **Regression guard:** `tests/unit/phase2-admin.test.ts` sends a three-character slug through the Worker handler, and `tests/unit/draft-compatibility.test.ts` checks the legacy validator's accepted and rejected boundaries.

## Content searches can print local secret assignments

### Earlier incident

- **Symptom:** A repository content search printed matching assignment values from `.env.migration.local` in agent tool output.
- **Verified cause:** A raw `rg -n` search included the local environment file. The output included staging and production PostgreSQL connection URLs and a Cloudflare migration API token. No value was used by a process or network request, and no external resource was accessed.
- **Status:** Credential rotation remains deferred per the owner's standing instruction. No Production DB reads or writes were authorized in this incident.

### Recurrence on 2026-11-15

- **Symptom:** A delegated `rg` search included assignment lines from `.env.migration.local` in that agent's tool output.
- **Follow-up:** The agent then performed only the already-authorized read-only request to the pinned staging R2 listing endpoint. No production calls or writes occurred.
- **Status:** Credential rotation remains deferred per the owner's standing instruction.

- **Solution:** Keep secret values out of chat and use key-only checks when verifying environment configuration. Rotate affected credentials only when the owner proceeds with rotation.
- **Regression guard:** Exclude all `.env*` local files from content searches. Prefer key-only checks for configuration presence; do not inspect values. Never print, copy, hash, quote, or infer credential values during diagnosis.

## Local Cloudflare variables saved outside the repository

- **Symptom:** Credentials were saved, but a repository-local check cannot find `.env.cloudflare.local`.
- **Verified cause:** Shell redirection created the file in the shell's current directory rather than the repository root.
- **Solution:** Confirm `pwd` is the repository root before saving, then verify only variable presence and that `git check-ignore .env.cloudflare.local` succeeds. Never print credential values.
- **Regression guard:** Use ignored `.env.cloudflare.local` for local Cloudflare secrets. Prefer a hidden prompt or secret manager so token literals do not enter shell history. `>>` appends and `>` replaces file contents.

## Windows Chrome is unreachable from the WSL browser bridge

- **Symptom:** `chrome-devtools-axi` in WSL returns `BRIDGE_NOT_READY`, while its auto-connect mode cannot find the signed-in Windows Chrome. The connected container Playwright browser may show only `about:blank`, and `mcp__playwright` may fail because `/opt/google/chrome/chrome` is absent.
- **Verified cause:** Windows Chrome and the WSL/Linux bridge are separate processes and loopback networks. Chrome 136+ also ignores remote-debugging switches for its default profile; a separate user-data directory is required. The working Windows Chrome in this environment is Chrome 157, and its default-profile instance is not the CDP target. The authenticated Admin tab can also be open in a different Chrome profile from the CDP target. The Playwright MCP's default launch requested a system Chrome at `/opt/google/chrome/chrome`, which is absent. WSL also lacked the browser runtime libraries `libnspr4`, `libnss3`, `libsmime3`, and `libasound.so.2`.
- **Solution:** Use a dedicated persistent profile at `%LOCALAPPDATA%\CodexChromeDebug` with remote debugging on `127.0.0.1:9237`. Run browser tools from Windows PowerShell, not WSL:

  ```powershell
  $chrome = "$env:ProgramFiles\Google\Chrome\Application\chrome.exe"
  $profile = Join-Path $env:LOCALAPPDATA "CodexChromeDebug"
  Start-Process -FilePath $chrome -ArgumentList @(
    "--remote-debugging-port=9237",
    "--user-data-dir=$profile"
  )
  Invoke-RestMethod http://127.0.0.1:9237/json/version | Select-Object Browser
  $env:CHROME_DEVTOOLS_AXI_BROWSER_URL = "http://127.0.0.1:9237"
  # Uncomment if the CLI bridge's default port 9224 is occupied.
  # $env:CHROME_DEVTOOLS_AXI_PORT = "9239"
  npx -y chrome-devtools-axi@0.1.35 pages
  ```

  The profile can retain its own Cloudflare login between sessions, subject to normal session expiry. Complete login in that Chrome window when prompted. Confirm the exact Worker URL is listed by `chrome-devtools-axi pages` from Windows PowerShell before relying on the authenticated Admin tab. If the CLI bridge's default port `9224` is occupied, set `CHROME_DEVTOOLS_AXI_PORT` to `9239` while keeping `CHROME_DEVTOOLS_AXI_BROWSER_URL` at `http://127.0.0.1:9237`. Keep the CDP listener on Windows loopback; do not copy cookies or JWTs into files, chat, or shell history. Do not use `CHROME_DEVTOOLS_AXI_AUTO_CONNECT` from WSL or assume the container browser is attached to user Chrome.

  For the WSL Playwright MCP, pin its package to the version matching the installed Playwright browser, pass `--headless --executable-path <matching-chromium>`, and set `LD_LIBRARY_PATH` to a user-local directory containing the missing runtime libraries. This environment now uses MCP `0.0.86`, Chromium `1255` / Chrome `159`, and libraries extracted under `~/.local/share/playwright-runtime`; this avoids needing system package installation. The matching binary is `/home/supabase/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome`. For one-off access to the existing signed-in Windows Chrome, Playwright Core in Windows Node can connect with `chromium.connectOverCDP('http://127.0.0.1:9237')`; report tab metadata and exit without calling `browser.close()`.

  Computer Use is separate from browser/CDP access. Its bundled `@oai/sky` can be imported by the sibling Windows `node.exe` after setting `CODEX_CLI_PATH` to the matching Codex CLI and using PowerShell's `--%` stop-parsing marker. `list_apps()` works without screen access, but `get_window_state()` or app control may require a host app-approval prompt. If that prompt cannot be presented, use the authorized Chrome DevTools or Playwright CDP route; do not bypass host approval. Never install `@oai/sky` from npm.
- **Regression guard:** From PowerShell, `/json/version` must report a Chrome browser, and `chrome-devtools-axi pages` must list the exact Worker URL for the expected user-controlled tab before any interaction. A Playwright CDP smoke may report context/tab counts and exit without closing the browser. For the local Playwright MCP, verify its configured executable exists and a Playwright launch can load a local data URL. If a check sees a different target or no target, stop rather than inspect another profile.

## Staging Worker Access setup required MFA and an App Launcher policy

- **Symptom:** The Cloudflare dashboard was signed in, but the `nextap-phase2-admin-staging` Worker redirected to Cloudflare Access and showed “No authentication methods set up”; the export API could not receive an app assertion.
- **Verified cause:** The Access app had an interactive allow policy and a Service Auth policy, but the App Launcher had no associated policy. Its “Set up MFA” link routed to the launcher, which refused access without a launcher policy. Cloudflare Access settings already allowed the Authenticator application method. Dashboard login alone did not satisfy the Worker’s `cf-access-jwt-assertion` and staging staff capability checks.
- **Solution:** The App Launcher now has an Allow policy with an Include rule for the exact account-owner email. The account owner completed 2FA and App Launcher setup. Do not change the staging Worker's Access policy, extract browser cookies, or weaken auth. The staging staff identity/capability and active publication requirements remain separate.
- **Regression guard:** Confirm an authenticated staging request reaches the Worker rather than an Access redirect. Keep assertions, cookies, and factors out of chat, logs, source control, and plaintext project docs.

## Staging Worker returned Unauthorized with legacy staff schema

- **Symptom:** After Access login, `GET /admin/businesses` returned plain-text HTTP 401 `Unauthorized` from `nextap-phase2-admin-staging`.
- **Verified cause:** Live staging D1 uses legacy `staff_identities(id, access_sub, email, status)` and `staff_capabilities(staff_id, capability)`. The current Worker looked for `subject`, `active`, and `business_id`; a query error was caught by Access identity resolution and became a null identity, which the runtime returned as 401. The D1 migration ledger lists `0004` as applied, but the live schema does not match the checked-in `0004_admin_staff_capabilities.sql` contract.
- **Solution:** Deployed staging Worker version `0f2821d4-59f1-473c-8fd6-f2c86f237445` supports both schemas. In legacy staging it matches verified JWT `sub` exactly to `access_sub`, checks `status='active'`, and maps only legacy `staging:read` to read-only `read`. It does not grant publish. The authenticated `/admin/businesses` read now returns HTTP 200. No D1/R2 writes were made.
- **Regression guard:** `tests/unit/phase2-admin.test.ts` covers current and legacy schemas, exact subject matching, inactive identities, and staging-only read normalization with SQLite. Keep schema errors fail-closed; never match by email or map read to publish. Before adding a publish grant or activating a synthetic publication, reconcile D1 migration contents/history and require explicit least-privilege review.

## Staging Worker returns Unauthorized against legacy staff schema

- **Symptom:** After Cloudflare Access authentication, `GET /admin/businesses` returned plain-text HTTP 401 `Unauthorized` from `nextap-phase2-admin-staging`.
- **Verified cause:** The live staging D1 stores legacy staff columns `staff_identities(id, access_sub, email, status)` and `staff_capabilities(staff_id, capability)`. The checked-in Worker expected `subject`, `active`, and `business_id`; its staff lookup failed closed and the runtime converted the failure to 401. The database migration ledger listed `0001`-`0007`, but its recorded `0004_admin_staff_capabilities.sql` content did not match the current checked-in migration/source contract.
- **Solution:** The staging Worker now supports both known staff schemas. For the legacy schema it matches only the verified Access JWT `sub` to `access_sub`, requires `status='active'`, joins through `staff_id`, and maps only the legacy `staging:read` capability to read-only `read` in staging. It grants no `publish` capability. Staging Worker deployment `0f2821d4-59f1-473c-8fd6-f2c86f237445` is serving 100%; authenticated `GET /admin/businesses` returned HTTP 200 with one business. No D1/R2 rows or objects were written.
- **Regression guard:** `tests/unit/phase2-admin.test.ts` uses real in-memory SQLite schemas to cover both contracts, exact Access-subject matching, active/suspended identities, and staging-only read normalization. Keep schema failures fail-closed and never map email or `staging:read` to publish.

## Private staging media bucket exposed through managed r2.dev

- **Symptom:** An unauthenticated GET of the synthetic private source object returned HTTP 200, 1,226,265 bytes, from `pub-474c330b22c94ee8b1d94c3cb6b01456.r2.dev`.
- **Verified cause:** Cloudflare's managed `r2.dev` URL was enabled for private bucket `nextap-staging-private` (`474c330b22c94ee8b1d94c3cb6b01456`). The first 404 probe used the public bucket's domain and did not test private-bucket access.
- **Solution:** Disabled the managed `r2.dev` URL for only `nextap-staging-private`. The control-plane readback reported `enabled=false`; one subsequent anonymous GET of the same source key returned HTTP 401. Bucket contents, Worker bindings, public bucket, and custom domains were not changed.
- **Regression guard:** For every private bucket, verify the exact managed-domain setting is disabled and test the exact source key against that bucket's actual anonymous hostname. A 404 from the public bucket hostname does not prove private-bucket denial. See full-profile v3 staging evidence (`.unlazy/phase3-step4/evidence/performance/full-profile-v3-staging-2026-11-19.md`).

## Scratch Worker page shows Unauthorized

- **Symptom:** Opening the scratch Worker root or a protected route shows plain-text `Unauthorized`, or the Phase 4 diagnostic links fail after the Cloudflare Access login.
- **Verified cause:** The Worker protects `/`, `/admin/*`, and Phase 4 diagnostic paths with verified Access JWT and staff checks. The diagnostic UI is served at exact `/__phase4`; `/__phase4/identity` returns 401 when the Worker cannot verify the Access assertion, while later diagnostic authorization returns 403 for a subject/grant mismatch. An Access edge 403 is distinct from a Worker 401/403. The scratch Access owner policy was found with email and MFA selectors both under `Include`, which treats selectors as alternatives. It was corrected to exact owner email under Include and `auth_method=mfa` under Require. Scratch D1 active staff identity and inventory/export grants were independently verified. Cloudflare subsequently recorded two denied Access logins after that correction; the auth log does not expose a denial reason. The user confirmed the Google sign-in flow did not prompt for MFA. After the MFA requirement was removed from this exact-email-only scratch policy, the user confirmed that the diagnostic UI opened. This confirms the scratch policy's MFA requirement was incompatible with the available Google authentication flow, not a general production Access problem. The diagnostics-enabled scratch router redirects `/` and `/__phase4/` to `/__phase4`; the active deployed version is recorded in the runtime evidence file.
- **Solution:** For this isolated scratch app only, keep the exact owner email as the sole Include selector and no MFA Require selector because the configured Google flow did not satisfy `auth_method=mfa`. The Worker still verifies the Access JWT and requires the exact diagnostic subject plus an active scratch D1 identity with global `inventory` and `export` capabilities. Do not copy this scratch MFA exception to production. After any policy change, start a fresh session for the exact hostname. If authorization fails, check `/__phase4/identity` and report only its HTTP status. Do not share the response subject, token, cookies, or headers.
- **Regression guard:** Tests in `tests/unit/phase4-cards/diagnostics.test.ts` cover root/trailing-slash redirects, flag-off behavior, JWT, subject, active-staff, capability, and route-method gates. Verify the scratch policy has exactly one owner-email Include selector and no MFA requirement, while Worker JWT and scratch D1 capability checks remain enabled. Confirm the deployed scratch version and `/__phase4/identity` HTTP status after policy changes; never log or share Access JWTs, cookies, or signed redirect query data.

## Local scheduled trigger returned 500, so offers never activated on schedule

- **Symptom:** `GET http://127.0.0.1:8789/cdn-cgi/handler/scheduled` returned `500` with body `exception`. Scheduled offers and notices stayed `scheduled` after their start time.
- **Verified cause:** `workers/phase1-foundation/src/index.ts` exported `scheduled` as a named export next to the Hono app. Workers dispatches cron events to the `scheduled` property of the default export, which was the Hono app, so the handler was missing and the runtime threw. Tests call the named export directly, so they passed.
- **Solution:** the default export is now `Object.assign(app, { scheduled })`, so the same object serves HTTP routes and the cron handler. The local trigger returns `200`, and a notice with a start 40 seconds ahead became `active` with its start work `completed` after the trigger.
- **Regression guard:** `tests/integration/phase1-scheduled-publication.test.ts` covers the scheduled processing; the local trigger was checked by hand against the wrangler dev server.

## A busy cron run hit the subrequest limit and left scheduled offers waiting forever

- **Symptom:** When many scheduled starts or ends fell due in the same five minutes (12 pages, each with 12 new photos, in the local test), some offers and notices never went live and the cron never tried them again.
- **Verified cause:** The run claimed up to 50 transitions at once and then published them one by one. Cloudflare refuses an invocation's subrequests past its limit (free plan: 1,000 to D1, R2 and other Cloudflare services, 50 to the internet; paid: 10,000). In the local stand-in that refuses the 1,001st call, the run made 1,000 calls, 6 transitions were published, and 6 stayed `claimed`. The step that marks a failure needs subrequests too, so it was refused as well, and the claim query only takes `pending` or `failed` rows, so those 6 were never picked up again.
- **Solution:** `scheduled-work.ts` counts every subrequest of the run (`domain/subrequest-budget.ts` meters the D1, R2, KV and fetcher bindings and the purge fetch) and stops at 90% of the plan's limit, minus 50 calls kept for bookkeeping. It claims only as many transitions as the budget can likely run (150 calls kept per publish, or the largest cost seen in the run), puts back any it stops before as `pending` without counting an attempt, and leaves catalog and static page repairs queued. Scheduled transitions run first, then catalog repairs, then static page repairs. Fresh work is claimed before retries (`ORDER BY attempts, due_at_utc`), so a page that keeps failing cannot use up every run. A single page too large for a whole run is recorded as `failed` with `subrequest_budget_exceeded` and logged. `CRON_SUBREQUEST_LIMIT` unset means the free plan. The account is on Workers Paid, so the root `wrangler.jsonc` sets it to `10000` (Dec 12); it takes effect only with a deploy of this code.
- **Regression guard:** `tests/integration/phase1-cron-subrequest-budget.test.ts` runs the busy case against a stand-in that refuses the 1,001st call: three runs (753, 704 and 284 calls), none refused, all 12 transitions completed, each page published exactly once, every linked photo in R2. `tests/unit/scheduled-work-budget.test.ts` covers the claim size, a cut in the middle of a publish, a page too large for a run, a refused call swallowed inside the static refresh, and the paid limit. `tests/unit/subrequest-budget.test.ts` covers the stop lines and the metering.
- **Run killed mid-way (follow-up, migration 0021):** a run killed for another reason (the cron CPU limit, a deploy) used to leave a row `claimed` forever. `page_schedule_work.claimed_at` now records the claim; the next run takes a claim older than 15 minutes again, and the publish stays conditional on the D1 page pointer, so a slow first run that comes back cannot publish twice. Guard: `tests/integration/phase1-cron-stale-claim.test.ts` (claim kept at +5 min, taken and published once at +16 min, the first run then finishes without a second publication, and a NULL claim from before the column is taken).


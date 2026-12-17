<!-- Agreed plan to finish the rebuild and reach production (2026-12-17). Owns the ordered slices and their done lines;
     current branch state is in continuation-prompt-cloud.md, lanes and rules in CLAUDE_ORCHESTRATOR_HANDOFF.md section 3. -->

# Finish plan: from j10 branches to production

Written 2026-12-17 after a read-only audit by the architect lane (Astra) and a debate round with the orchestrator (Claude).
Every claim marked "verified" was rechecked by the orchestrator against the code. Owner priorities: no regressions, no
new scope, reach production correctly. Never weaken a check, never drop or re-time an animation, owner photo compression
stays in the owner's browser.

## Where things stand

Branches (GitHub): `j10-tpl-int` (integration), `j10-tpl-fix` (= tpl-int + 4 fix commits, c0cfd06), `j10-photo-q`
(4921cb7: unreviewed quality-search WIP 2f72b2b + sample photos in `tests/fixtures/photo-samples`). Base for regression
comparison: `25e413a`. Staging builds from `claude/project-thread-yl8kz5`; ask the owner before pushing there.

Verified findings:
- `npm run check:file-budget` fails. `workers/phase1-foundation/src/domain/catalog.ts` is 509 lines (498 on base): a new
  regression from the `catalog_id_taken` fix. `publication.ts` is 551 on base, 553 now. `site-templates.ts` is 866 lines
  (the check stops at the first failure, so it is not reported yet). The checker has no data-file exemption
  (`scripts/check-file-budget.mjs:11-12,42-45`).
- `npm run check:customer-view`: 10/10 pass on `j10-tpl-fix`.
- Migration `0049_site_template.sql` adds nullable columns: existing pages stay on the classic template.
- Order limiter (`workers/phase1-foundation/src/routes/pager.ts:99-104`): the first limiter key is `${ip}:${slug}`.
  Guests on the same café Wi-Fi share one public IP, so they share that limit. This is the likely cause of S-b
  (15 of 30 orders refused with 429), and probably a real app problem, not only a test artifact. The order guard already
  has a per-phone cookie key (`domain/pager-order-guard.ts:42-44`, `deviceKey`).
- Phase 3 code that already exists, not yet proven on staging: owner one-time-code sign-in through Resend
  (`routes/owner-sign-in.ts`, `domain/sign-in-code-email.ts`, migration 0041), own tap counter (`routes/taps.ts`,
  `domain/taps.ts`, nightly job in `scheduled-work.ts`).

Journey failures from run 3 (32 passed / 43 failed / 6 skipped) still open after the 4 tpl-fix commits, with the
likely cause (each must be confirmed with evidence before it is fixed):
- Harness or environment: J2/E6 click timeouts; J5 Wi-Fi, order count, Arabic name spacing; J8 stamps-per-item and CSV;
  E1 "SENT" case; E7; E8 tap targets at 1440; E10 back.
- App: quick-action row 8-13 px over the update band when update text exists (check the design reference first);
  J6 wrong PIN shows "Something went wrong" instead of "Wrong PIN"; S-d two product cards overflow at 390 px; S-a 101st
  product answers `invalid_request` instead of `catalog_product_limit`; J9 archive and E4 `invalid_request`; S-c; S-e.
- S-b limiter: see above.

Phase 3 status (plan: `docs/REBUILD_EXECUTION_PLAN.md` Phase 3; spec: `docs/specs/NEXTAP_PHASE_3_EXECUTION_SPEC.md`):

| Item | Status | What is left |
|---|---|---|
| Frozen release candidate, full local gate | Missing | Record commit, lockfile, build version, checksum; all gates green |
| Cloudflare account, isolated staging resources, secrets | Partial (`.github/workflows/staging.yml`, `infra/cloudflare/STAGING.md`) | Inventory the real account: D1/R2/KV/Workers/Access, order Durable Object, tap dataset, Resend secrets, cache tokens |
| Owner emailed-code sign-in | Done in code | Staging proof: delivery, 10-minute expiry, rate limits, 5 tries, owners isolated from each other |
| Own tap counter | Done in code | Staging proof: beacon, Analytics Engine, nightly D1 totals, owner report |
| Order Durable Object, stamps, error-only logs, cleanup cron | Partial | Staging bindings, retention, measured cost |
| Static pages and direct R2 photo delivery, privacy, aliases | Partial | Staging proof of routes, private-object denial, cache freshness, purge, rollback |
| Staging acceptance of all workflows | Missing | Fresh evidence per Phase 3 exit row |
| Performance (390x844, slow 3G, 4x CPU) and cost (under $30) | Missing | Raw samples on staging, 120-image synthetic café |
| Isolated production resources, exact-build deploy | Missing | After staging passes |
| Production hostname, DNS, traffic switch | Owner decision | Later cutover |

## Debate outcome (Astra vs Claude)

1. Baseline: run on base `25e413a` only what exists there (check:all parts, Vitest, customer-view, E2E specs that
   existed on base such as `customer-view.spec.ts` and the older owner/staff specs). The new `journey-*` and
   `site-templates-*` specs do not exist on base. Run them on the clean Linux container; call a failure "environment"
   only after reproducing the same spec and fixture in both environments and comparing the failing assertion and requests.
2. S-b limiter: an app investigation comes first. Read the limiter thresholds, measure orders per IP per minute, and propose
   a phone-aware key (the phone cookie) with a per-IP ceiling sized for a full café on one Wi-Fi. The owner gets the
   numbers and options before any limit or policy changes.
3. File budget: split `catalog.ts`, `site-templates.ts` (data apart from logic) and `publication.ts` to 500 lines or
   fewer each. No checker exemptions. All three must be split before the freeze, because `check:all` includes the budget.
4. Order: a read-only staging inventory (account, resources, bindings, Access, Resend sender) runs in parallel with the
   fixes; it touches no app files. Resource writes, staging deploys and pushes to `claude/project-thread-yl8kz5` wait
   for the local freeze gate and the owner's yes.
5. Photo: no integration of `j10-photo-q` without evidence. The done line includes a full sweep table
   (14 photos x every slot) checked into `tests/fixtures/photo-samples/measurements`. `owner-photo-crop.spec.ts` must
   make its 3000x2000 JPEG at runtime from a fixture PNG (sharp) instead of the `E:` path.

## Ordered slices

Lanes (cloud session, Claude subagents): Haiku high = runs tests, browser evidence, screenshots, recordings;
Sonnet high = medium coding and all E2E spec writing; Opus medium = risky work (limiter, auth, security, money,
migrations, photo algorithm). One task per agent; each slice touches at most ~5 product files. Only one Playwright
run at a time. The orchestrator reruns the gate and reads the diff before merging each slice.

1. **Baseline and classify.** Done line: a table of every gate and E2E spec on base and on `j10-tpl-fix`, with each
   failure labelled harness, environment or app, with evidence (failing assertion, request or screenshot path). Lane:
   Haiku runs, Sonnet fixes specs. Gate: none (measurement only).
2. **Journey app fixes**, one slice per failure group in the list above. Done line: every `journey-*.spec.ts` file has
   0 failed (only the 6 documented fixme stubs skipped). Each app fix comes with a test that fails before and passes
   after. Vitest green. `check:customer-view` 10/10. CSS/JS +0 B unless the fix needs bytes, and then the owner is told.
   Lane: Sonnet; Opus for S-b (limiter) and J3 loyalty locking. Gate: the affected spec, then `npm test`.
3. **File budgets.** Done line: `npm run check:file-budget` passes, with `catalog.ts`, `site-templates.ts` and
   `publication.ts` each at 500 lines or fewer, no exemptions, and no behaviour change (Vitest and template specs
   unchanged). Lane: Sonnet. Gate: `npm run check:all`.
4. **Photo compressor.** Done line: no file is worse or over its cap; at least 129/141 slot files reach SSIM 0.95; no
   extra encode time for normal photos and at most 20 % for degraded ones; the full sweep table is committed; the crop
   spec is portable and passes. Report what the owner sees while compressing (background, preview, progress). No UI
   change. Lane: Opus (algorithm), Sonnet (spec), Haiku runs. Gate: `tests/unit/owner-photo-*.test.ts`,
   `owner-photo-crop.spec.ts`.
5. **Local freeze.** Done line: a named commit with all of these green and recorded: `npm run check:all`,
   `check:customer-view` 10/10, `check:bundle-budget`, `check:encoding`, tsc, eslint, Vitest, every journey and
   template spec; lockfile, build version and checksum recorded. Then ask the owner and merge into
   `claude/project-thread-yl8kz5`.
6. **Staging foundation (read-only, in parallel with 1-5).** Done line: inventory of account, resources, bindings,
   Access (staff only), Resend sender domain (SPF, DKIM, DMARC) and secrets, with what is missing. Lane: Opus. No
   writes until the owner approves.
7. **Staging acceptance.** Done line: every Phase 3 exit row has fresh staging evidence (auth, privacy, analytics,
   orders, backups and restore, rollback, performance at 390x844 slow 3G 4x CPU, cache, under-$30 cost projection);
   traceability updated. Lane: Sonnet/Opus fixes, Haiku evidence.
8. **Isolated production.** Done line: separate production resources run the exact staging-accepted checksum behind a
   protected or unrouted endpoint; separation, migration, health, backup and rollback checks pass. Lane: Opus.
9. **Production release.** Done line: hostname, TLS, cache/purge and smoke checks pass before any traffic change.
   Owner authorizes DNS and timing.

## Progress (2026-12-17, cloud orchestrator on `j10-tpl-int`)

- Slice 1 done: E2E classified on base 25e413a and on the fix branch (78 harness, 1 environment, 6 app, 0 regressions).
  The E2E summary now finds its JSON reports (`PLAYWRIGHT_JSON_OUTPUT_FILE` in `e2e-j10.yml`).
- Slice 2 in part: S-a 101st product answers `catalog_product_limit` on the owner route (staff route still
  `invalid_request`); J9/E4 read the business revision from the overview; J6 counter proxy sends the Worker's origin;
  S-d measures after the tab slide. Missing guest scripts `sent-order.js` and `group-cart.js` added to the published
  asset map (unit test derives the list from `lazy-loader.js`; before 1 failed, after 34/34).
- S-b done (owner decision 2026-12-17, option 1): orders are limited per phone ID (`nx_pager` cookie) 6 a minute, with a
  ceiling of 45 a minute per guest address and page and 60 a minute per page (`PAGER_PHONE_LIMITER`,
  `PAGER_ORDER_IP_LIMITER`, `PAGER_ORDER_PAGE_LIMITER`). Wi-Fi form, order status/cancel and loyalty card keep 15/30.
  Evidence: `tests/integration/phase1-pager-phone-limit.test.ts` (30 guests on one address: 15 before, 30 after).
  A production config needs the same three bindings.
- Slice 4 done: sweep `tests/fixtures/photo-samples/measurements/all-{before,after}-slice4.tsv` (141 rows): SSIM 0.95
  on 134 (was 129), degraded 6 (was 11), 0 files bigger, 0 over 25 KB, median 276 to 198 ms, p95 3477 to 2000 ms.
  The owner dev server now serves the compressor's Web Worker (`apps/owner/vite.config.ts` fs.allow, dev only);
  crop spec 4/4 on GitHub, photo Vitest browser files 47/47. Compression stays in the owner's browser.
- Gates at `j10-tpl-int` after these merges: types, lint, architecture, docs, file budget, encoding, stories, 10/10
  customer-view; Vitest 1852 passed, 2 skipped; the only failures on a machine without Chromium are the 3 browser files
  (`public-journeys`, `staff-locale`, `owner-photo-slots`), which run on GitHub (`[vitest:...]`).
- Open in slice 2: J2 (E2E worker lacks the invitation key), J5, J8 republish of "Collect N stamps", E6 draft lost on
  401, E7, E8, E10 back button, S-a 24 of 100 products visible, S-c, S-e; J6 expects a lock after 3 wrong PINs, the
  server locks after 5 (`CASHIER_PIN_TRIES`). Dedupe limiter answers 429 to a retry of an order that went through.
- Slice 5 prep: CSS budgets pass if each app scans only the files it ships (staff 16,457 of 16,613; owner 15,036 of
  20,806), no visual change; not yet built.

## Owner decisions needed

- ~~S-b: the order limit for guests on one café Wi-Fi~~ decided 2026-12-17: per phone, see Progress.
- J6: lock the cashier after 3 or 5 wrong PINs (server: 5). E6, E10 and J8 behaviour (see Progress).
- Cloudflare account access, secrets and the Resend sender domain for staging and production.
- Production hostname and when to switch traffic.

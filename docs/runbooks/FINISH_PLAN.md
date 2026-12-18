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
comparison: `25e413a`. `claude/project-thread-yl8kz5` is the public demo branch (it deploys only the demo); staging deploys only from `release/staging`. Pushes to the demo branch need the owner's yes.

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
   `claude/project-thread-yl8kz5` (demo branch), then PR into `release/staging`.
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
- Slice 2 in part: S-a 101st product answers `catalog_product_limit` on the owner route and on the staff route (shared check in
  `assertCatalogProductCount`, staff app shows the message); J9/E4 read the business revision from the overview; J6 counter proxy sends the Worker's origin;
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
- Status and cancel checks follow the order rule (owner decision 2026-12-17): per phone 6 a minute (`check:` keys on
  `PAGER_PHONE_LIMITER`), ceiling 45 a minute per guest address and page; older configs keep the IP limit of 15. Old
  code fails 3 of the 4 new tests in `phase1-pager-phone-limit.test.ts`; Vitest 1857 passed (a5d4edc).
- Journey spec fixes on `j10-journey-fix` (test-side only, evidence in the E2E results check run of each commit):
  J2 2/2 (the E2E worker gets the invitation key; the spec sends the grant revision the invite answers with);
  J5 8/8 (2 items per category show until SEE MORE, `catalog.js` PREVIEW_COUNT; the forgiving search finds "latte"
  for "flat", so it searches "flat white"); F1 passes (a price's text boxes are grouped into lines by shared height:
  the 0.8em currency starts lower on the same line); S-a opens every SEE MORE before counting 100 items; S-a and S-c
  add through the item window (a card's + opens it, as on base 25e413a; Add to cart rests after a tap on purpose).
- App items left for the owner: decided 2026-12-17 (see "Owner decisions needed"): E6, E8 (39 px cart group), E10 and
  J8 accepted as is; J6 lock after 5 wrong PINs. Specs aligned in 230ec18. J8 keep notice was harness (default range
  "Today" never marks a download; the spec picks "All kept"); E6 retitled (77e294d).

## Progress, second cloud run (2026-12-17, orchestrator on `j10-tpl-int`)

This run worked in the cloud; `j10-tpl-int` is pushed only with the owner's OK.

- E7/S-b/S-e were harness, not app. The counter's full-screen "Tap anywhere to turn the ring on" gate
  (`counter-ring-host.tsx`, owner decision Dec 14) covered the cashier list: `signInCashier` now taps it first when the
  ring is on (590ae6f). E7 Tab search no longer matches focus resting on `<body>` (7828819). S-e: the 409 message is a
  `role=status` line and the spec waited for an alert (5442e52). Each 2/2 locally.
- Merged into `j10-tpl-int`: `j10-cashier-signin`; `j10-journey-fix` (d9ede3a; conflict in `signInCashier` resolved
  keeping both); `j10-perf-3g` (b58bc14) with lint fix 7b26f9f (Node and browser globals for `tests/perf-3g`);
  `j10-business-presets` (44aae7f) through `j10-presets-int` with fixes: tsc/eslint (8546074), waiter tests (aa603ec,
  df8d743), shorter catalog data (0f439fb).
- REGRESSION FOUND AND FIXED (e892a2b): every existing page is stored as "general" (migration 0012 default) and general
  has no on-site orders, so the presets branch removed the waiter page and the owner waiter tables from every existing
  cafe. `takesTableOrders` now keeps them for general (base behaviour); other types only with on-site orders;
  `GET /order-modes` returns `tableOrders`.
- Guest budgets raised with the owner's OK (9b0f152), minified Brotli: cart.js 11778, catalog-data.js 2399,
  catalog.js 13271, site.css 15385. J5 Bakery: a chosen category shows all 3 items and SEE MORE is hidden (55a880c).
- Slice 5 CSS option a2 done (664bcb1, merged 7abd38f): each app's Tailwind CSS scans only the code it ships
  (`apps/shared/tailwind-sources.ts`, build only; dev unchanged). Initial CSS gzip staff 18727 to 15761 (limit 16613),
  owner 21074 to 13961 (limit 20806); `check:bundle-budget` passes. `tests/unit/app-css-coverage.test.ts` checks that
  every class in built JS has a rule (805 staff, 767 owner); it skips without a build, and CI runs `npm test` before the
  build. Built-app before/after screenshots: no visual change (every differing pair also differed between two runs of
  the same tree); staff coverage is thin (13 staff screens REVIEW-MISS on both trees).
- Repo hygiene: 8546074 committed a `node_modules` symlink by mistake (`.gitignore` had `node_modules/`, which does not
  match a link); untracked and the ignore rule fixed in 4c69261. Never symlink `node_modules` inside a worktree that
  gets committed.
- Gates at 4c69261 (orchestrator run): tsc, eslint, architecture, docs, file budget, encoding, stories pass;
  customer-view 10/10; `build:apps`; bundle budget pass; Vitest 262/265 files (1881 passed, 2 skipped); only the 3
  browser files fail to launch Chromium here (`public-journeys`, `staff-locale`, `owner-photo-slots`).
- Full local E2E at 4c69261 (mobile; templates also desktop): journey-j10 5/0, j2 2/0, j3 7/0, j7 3/0 (1 fixme), j9 5/0,
  stress 5/0, templates all pass. Failures only `video.saveAs` ENOENT on that machine (ffmpeg build mismatch, after the
  assertions: j1 x2, j4, j5, j6 x3, template pick/staff desktop), plus the owner items since aligned in 230ec18/77e294d.
- Local machine notes: the pinned Playwright wants browser build 1255 and the machine has 1243; use
  `PLAYWRIGHT_BROWSERS_PATH` pointing at a folder with 1255 to 1243 symlinks. Set `NEXTAP_EVIDENCE_DIR` or evidence goes
  to a literal `E:\` folder in the repo. Playwright runs rewrite tracked `tests/e2e/.playwright-mcp` files: restore them
  before committing.
- Open: owner app at 320x568 has tap targets under 44 px (also on base, not a j10 regression): catalog "Move up" buttons
  41x44 (`categories-panel.tsx:41`, `product-card.tsx:99`); loyalty checkbox "Stamps are on" and 5 radios 22x22
  (`loyalty.tsx:207, 242, 262`). E8 owner checks fail on these. Harness false positive: `smallTargets`
  (`tests/e2e/journey-guest.ts`) counts aria-hidden clipped base-ui inputs.
- Still open: S-a staff catalog route 101st product (`invalid_request`).
- Done (2026-12-18, `j10-dedupe-retry`): a retry of an order that went through (same idempotency key within the dedupe
  minute, from the same phone cookie, or the same address when the phone has no cookie) answers 202 with its order id,
  uses none of the order limits and rings no one (`routes/pager.ts` orderRetry, `OrderBook.sentBy`); another phone's copy
  of the key still answers 429. Evidence: `phase1-pager-phone-limit.test.ts` "a retry of an order that went through"
  (2 of 3 failed before, 3/3 after).

## Branch state after the second cloud run (2026-12-17)

- `j10-tpl-int` = the commit that adds this section: everything above merged and verified. Not pushed yet; pushes of
  `j10-*` branches need the owner's OK.
- `j10-presets-int`, `j10-css-scan`, `j10-cashier-signin`: local only, merged into `j10-tpl-int`.
- `j10-journey-fix`, `j10-perf-3g`, `j10-business-presets`, `j10-asset-map`, `j10-check-limit`, `j10-phone-limit`,
  `j10-photo-fix`, `j10-fix-api`, `j10-fix-pin`: merged.
- Next: GitHub E2E and Vitest browser results for the pushed tip; the owner question on owner-app tap targets; then
  slices 7-9, which need the owner's OK (Cloudflare access, secrets, Resend domain). Staging release path (push to
  the demo branch, PR into `release/staging`) approved by the owner on 2026-12-18.

## Owner decisions needed

- ~~S-b: the order limit for guests on one café Wi-Fi~~ decided 2026-12-17: per phone, see Progress.
- ~~J6: lock the cashier after 3 or 5 wrong PINs (server: 5)~~ decided 2026-12-17: 5 wrong PINs; the test now sends 5.
- ~~E8: "Order together" is 39 px tall on a 320 px phone (48 px design, page zoomed 320/390). Make it taller, or accept.~~ decided 2026-12-17: accepted as is; the test exempts only `button.cart-group` and keeps it at 39 px or more.
- ~~E10: Back from the item window leaves the page. Make Back close the window, or accept.~~ decided 2026-12-17: accepted as is.
- ~~E6: when the owner's session ends mid-edit, the add-product form closes and typed text is lost. Keep a draft, or accept.~~ decided 2026-12-17: accepted as is.
- ~~J8: changing loyalty settings does not republish "Collect N stamps" on the page.~~ decided 2026-12-17: accepted as is.
- ~~Counter ring screen: keyboard focus stays behind it when an order rings~~ decided 2026-12-17: kept as is.
- Owner app tap targets at 320x568 (see Progress, second cloud run): make the "Move up" buttons and the loyalty checkbox
  and radios at least 44 px, or accept.
- Cloudflare account access, secrets and the Resend sender domain for staging and production.
- Production hostname and when to switch traffic.

## Slice 5 freeze (2026-12-18)

Frozen code commit: `651d4328cc47241c14a5f43dc78f08152e275592` (branch `j10-tpl-int`). Recorded by the cloud orchestrator.
The repository defines no build version or checksum script (none under `scripts/`, `.github/` or `RELEASE.md`), so the
digests below were computed by hand with the commands shown.

Environment and inputs:
- Node v22.23.5, npm 10.9.9.
- `package-lock.json` sha256: `1a3f85e92c794467e963c9cf39841a72672058b8e03ecb37ad9e461156386c92`.
- Build checksum (`npm run build:apps`, then `find dist/apps -type f | LC_ALL=C sort | xargs sha256sum | sha256sum`, 246 files):
  `3bac54c8f4846d579be4a73d4faf5f43ce7eed6a4db9ed08df567bb990526b01`.
- Guest site assets (`git ls-files workers/phase1-foundation/public/profile-assets/site | LC_ALL=C sort | xargs sha256sum | sha256sum`,
  142 tracked files): `0b2e5afb9449140807fde17f087e10accec047b0245687368229d22a8639957c`.

Gate results at 651d432 (orchestrator-run):
- tsc 0, eslint 0; `check:architecture`, `check:docs`, `check:file-budget`, `check:encoding`, `check:stories` pass;
  `check:customer-view` 10/10; `build:apps` ok.
- `check:bundle-budget` pass (gzip bytes, re-read after the build): staff JS 119863, staff CSS 15761, owner JS 141463,
  owner CSS 13961; synthetic cover 6068 of 35000.
- Vitest: 262/265 files, 1885 passed, 2 skipped. The 3 browser files (`public-journeys`, `staff-locale`,
  `owner-photo-slots`) cannot launch Chromium on the cloud machine; they passed on GitHub ("Vitest browser results" on 1793aed).
- E2E on GitHub at 1793aed: 17 journey/template spec files, 1 failure: E8 owner tap targets (catalog "Move up" 40-41x44,
  loyalty inputs 22x22; present on the base; open owner question).
- E2E local at 651d432 (order specs after the retry fix): stress 5/0, J5 7/1 (environment: video), J6 2/3 (environment:
  video), J7 3/0, edge 22/1 (E8 owner question), J8 6/0.

Changes since 1793aed:
- c9dee9a: staff route answers `catalog_product_limit` (test fails before, passes after).
- 5ee96bf + 73303fc (pager): a retry of an order that went through gets its original 202 and order code, uses no
  limiter budget, and rings staff once (tests fail before, pass after; 12/12 phone-limit tests; pager/order/loyalty 426/426).

Staging facts (read-only check, 2026-12-18):
- Staging deploys only from `release/staging` (`staging.yml`); last deploy b1fef57 on 12-15 05:07 UTC. Merging
  `release/staging` into `j10-tpl-int` gives a tree identical to `j10-tpl-int`: nothing on staging is missing.
- `claude/project-thread-yl8kz5` deploys only the public demo.
- Release path per `infra/cloudflare/RELEASE.md`: push to the demo branch, PR into `release/staging`, the Tests check
  runs, merge deploys staging. The owner approved this path on 2026-12-18.
- Flag for the owner: run 49296023291 (12-14) uploaded a staging D1 export as an artifact on a public repository (the
  artifact is now gone). The demo `/health` reports environment "local".

- 2026-12-18: staging hostname `staging.nextap.services` (owner approved): script `scripts/ops/staging-hostname.mjs`, workflow `staging-hostname.yml`. First run is `status` (read-only apart from a 1-hour temporary token it deletes).
- 2026-12-18: owner approved `add` (incl. removing the old Vercel CNAME); run from the demo branch.

## Perf round 2 (2026-12-18, cloud thread)

- `j10-perf` = 0ec21c1 (fast-forward to `j10-perf-photos`, which contains `j10-perf-avifdl`). Details and numbers:
  `docs/runbooks/continuation-prompt-cloud.md` (Perf round 2, NEXT 2).
- AVIF: phones without AVIF now download no AVIF photo for offline or on a first visit (proof on GitHub, wire log).
- Offline photos wait until the page's own photos have arrived (`page-photos-done`); page photo order unchanged.
- Gates at 0ec21c1: tsc, eslint, architecture, docs, file budget, encoding, stories; customer-view 10/10 (services.js
  787/791, catalog.js 13072/13271); unit Vitest all pass except the browser-only file; the 3 browser Vitest files pass on
  GitHub (6203a30).
- Open owner decision: decode.js budget 417 -> 429 B so an AVIF without a twin is not downloaded 3 times on old iPhones.

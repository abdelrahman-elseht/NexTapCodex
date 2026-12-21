# Claude orchestrator handoff

Give this file to a new Claude Code session that continues the work. It describes how the work is run, what is decided, and exactly where it stands (latest: section 5c, 2026-12-16). It contains no credentials.

Start the new session in `F:\projects\NextapCloudflareRebuild` and tell it: "Read docs/runbooks/CLAUDE_ORCHESTRATOR_HANDOFF.md and continue from its Next steps."

## 1. Read first

1. `CLAUDE.md` / `AGENTS.md` in the repo root (project rules: read only what the task needs, INDEX.md per folder, ownership comments, known-issues index for real bugs).
2. Memory index, if the new session runs on this machine under the same Windows user: `C:\Users\elseh\.claude\projects\F--projects-NexTabCodex\memory\MEMORY.md` and the files it links (delegation routing, pager and Wi-Fi decisions, profile UI prototype, test TEMP on SSD, phase 2 decisions, hosting, owner visual editor). If that folder is not available, section 3 and 4 below are the summary.
3. Phase order: `docs/REBUILD_EXECUTION_PLAN.md` (Phase 1 done, Phase 2 active = local interfaces + local acceptance, Phase 3 = staging and isolated production).
4. Pager work: `docs/specs/NEXTAP_PAGER_WIFI_EFFICIENCY_SPEC.md`.

## 2. How the user wants to be worked with

- Reply in English, short and clear. Specific status ("Slice 4 done. Tests 448/448. Not pushed."), no filler. The user often writes in Egyptian Arabic; still reply in English.
- Claude is the orchestrator. Claude does NOT implement or visually review UI itself (Claude quota) unless the user explicitly says so for that task.
- Never one long agent run. Split work into bounded slices (about one screen or endpoint group, at most ~5 product files), 30-45 minute timeout, terse reports (at most 6 lines), a fresh run per slice unless resuming the same slice.
- Ask before: browser tests or benchmarks (see web-perf rule below), pushing, anything outward-facing. The user said yes to committing verified work in this repo; commit only the files of the task, never the excluded folders in section 6.
- The public page must match the prototype 100% in design AND motion, pixel for pixel. Never simplify a design or drop an animation.

## 3. Delegation lanes

**Current lanes (owner, 2026-12-16; these replace the Codex table below for Claude sessions):** Agent tool subagents. Testing, browser use, screenshots, screen recordings and real-user E2E: `model: haiku`, effort high. Medium coding: `sonnet`, high (the default coding lane). Hard or risky work (pricing/money logic, cross-layer security, migrations): `opus`, medium. Every brief: a Goal with a number the agent can measure itself, Scope, Out of scope, and the exact files and line ranges to start from (no broad reading). Shared slice rules (gates, budgets, UTF-8, commit format) went in one rules file every brief pointed to. Commit and push each finished part to `claude/project-thread-yl8kz5`.

Worktree pattern used 2026-12-16: the main checkout `F:\projects\NextapCloudflareRebuild` holds three files owned by the Codex sandbox user that Claude cannot delete, so integration ran in a clean worktree `E:\nextap-int` (branch `int-yl8kz5`, pushed with `git push origin int-yl8kz5:claude/project-thread-yl8kz5`), and each agent in its own worktree under `E:\nextap-wt\<slice>`, with `node_modules` as a junction to the main checkout's.

Older Codex lanes (history):

| Lane | Model id | Effort | Use for |
|---|---|---|---|
| Terra | `gpt-6.1-terra` | low | Routine verification (rerun gates, check a diff against its brief), trivial exact edits, lookups |
| Terra | `gpt-6.1-terra` | medium | Diagnosis, research, cross-layer investigation, inventories |
| Sol | `gpt-6.2-sol` | medium | All implementation: backend, tests, docs, prototype changes, optimization |
| Astra | `gpt-6.2-astra` | high | Architect/advisor: specs, plans, reviews of consequential choices. Only small critical implementation; never long implementation runs |
| Haiku | Agent tool, `model: haiku`, effort high | | UI slices and design exploration when told exactly what to build; mix with Sol so neither quota runs out |

Codex lanes run through the `codex-delegate` skill relay (installed at `C:\Users\elseh\.claude\skills\codex-delegate`). Always pass these flags (Windows sandbox stays `elevated`; these stop locked `node_repl.exe` from breaking sandbox setup):

```bash
node "C:/Users/elseh/.claude/skills/codex-delegate/scripts/relay.mjs" \
  --brief "<brief file in the session scratchpad>" --cd "<repo or folder>" \
  --model gpt-6.2-sol --effort medium --timeout 45m \
  --config mcp_servers.node_repl.enabled=false \
  --config 'plugins."browser@openai-bundled".enabled=false' \
  --config 'plugins."computer-use@openai-bundled".enabled=false' \
  --config 'plugins."unified-computer-use@openai-bundled".enabled=false' \
  --config 'plugins."codex-app-tools@openai-bundled".enabled=false'
```

- Codex desktop app open at the same time (2026-12-12): elevated setup fails ("setup refresh had errors") because it re-ACLs the app's running `runtimes\cua_node\...\node_repl.exe`. Add `--config windows.sandbox=unelevated` to every run; shell, rg, eslint and tsc work with it, and runs never run Vitest anyway. Lanes: Sol `gpt-6.2-sol` and Astra `gpt-6.3-astra`, both `--effort medium`.
- Run it with Bash `run_in_background: true` (never with a trailing `&`, or you lose the completion notification). Read only the report between `--- codex final report ---` and `--- end report ---`.
- Outside a git repo (the `F:\projects\Components` prototypes) add `--skip-git-repo-check`.
- Read-only review: add `--read-only`. Resume the same run with `--session <thread id>` (printed as "resume with: --session ...") and send only the delta.
- Web lookups inside a run: `--web-search live`.

Every brief must state: exact files, what not to touch, acceptance tests, allowed gates, "no commits, no installs, no git write commands", and terse report format. For any localized text: "write files as UTF-8 only (apply_patch or Node fs with "utf8"; never Set-Content/Out-File without -Encoding utf8), then run npm run check:encoding". Tell runs to use `npm.cmd` / `npx.cmd`.

Known sandbox limit: Codex runs cannot execute Vitest here (EPERM on temp dirs). Tell them not to try; the orchestrator runs the tests itself:

```powershell
New-Item -ItemType Directory -Force E:\nextap-tmp | Out-Null; $env:TEMP='E:\nextap-tmp'; $env:TMP='E:\nextap-tmp'; npx.cmd vitest run <files>
```

TEMP must be on E: (the F: drive is a slow hard disk; Miniflare tests time out there). Full suite: `npm.cmd run check:all` with the same TEMP. Only one Playwright E2E run at a time (ports 4193/4194).

Review rule: do not trust a run's self-report. Rerun the relevant tests yourself (or dispatch Terra low for routine checks), read the core diff for security-relevant or cross-cutting code, then commit.

## 4. Decisions already made (do not reopen)

- NexTap is not an ordering system. POS integration is dropped.
- Pager: guest types the table number printed on the table stand (no per-table QR, no list). Confirm sends Web Push to the branch's connected staff devices with the order details; nothing about the order is stored. Waiters get no login; an owner/manager with `page:edit` connects each device once from their own session; it keeps working after logout. Rate limits run before any database read.
- Pager UI (2026-12-10): concept "A, receipt pager", built on the EXISTING receipt design and animation pixel for pixel. Only additions: a Table number card in the on-site cart (same style as the delivery details card) and a Table row on the receipt (same style as the Order type/Details rows); the on-site stamp reads "Sent" instead of "Confirmed". The standalone mockups in `F:\projects\Components\receipt-printer\pager-options` were for choosing a concept only; their styling is not used.
- Wi-Fi: details are static (zero requests); lead capture stores leads in D1 (owner reads them later), 7-day maximum retention, now 2 D1 round trips per submit.
- Cron: `*/5 * * * *` for scheduled publishing and catalog repairs with an early-exit probe; `0 * * * *` for Wi-Fi lead expiry. The owner accepted up to 5 minutes of scheduling delay.
- Public delivery: published pages and media from R2 through a Cloudflare custom domain with caching and purge-by-URL; never `r2.dev`; no Cloudflare Pages deploys per business.
- No Durable Objects, WebSockets or polling queues for the pager.
- Item window (prototype): data-driven details (tags, facts, combo "includes") and option groups (single/multi with max, price per option, sold out). The real backend's catalog option groups have NO price per option yet; that needs a contract change before the owner screens.

## 5. Where things stand (2026-12-10, history)

Repo branch `NextapCloudflareRebuild` (main branch `beta01`). Not pushed. Commits in this stream:

| Commit | What |
|---|---|
| `e7c564b` | Earlier Phase 2 local work + pager slices 1a (subscription table, owner routes) and 1b (Web Push crypto/sender, guest submit, test ring, rate limits) |
| `440bdeb` | Slice 4: Wi-Fi lead submit in 2 D1 round trips (`POST /api/wifi-forms/:formId/leads`) |
| `756e00b` | Slice 5: two cron triggers |
| `12129a1` | Slice 6: docs (data model, schema decisions, traceability, Phase 3 secret/binding names) |

| `2b2d336` | This handoff runbook |
| `b8d54e3` | Catalog: per-option prices (`priceMinorDelta`), `soldOut`, multi-select groups with `max`, product `details` (tags, facts, includes) in `details_json` (migration 0016) |
| `b11eab2` | Public site: priced options and details in the item window; on-site table number + pager POST; receipt stamps Sent / Not sent |
| `81fba2f` | Owner app: `pager-devices.ts`, notification-only `public/pager-sw.js` (one notification per request), Pager devices screen for branch pages |
| `f32f512` | Branch publications embed `publicPageSlug`; previews and editors embed null and fall back to Not sent without a request |

| `3794c26` | Owner catalog editor: option selection/max/required/default, price add-on and sold out per choice, product tags/facts/includes |

Full suite 465/465 after `3794c26`. Pager slices 2 and 3 and the catalog option work are done. Phase 3 items (need the user and Cloudflare): R2 domain/cache/purge, VAPID secrets, rate-limit binding billing, CPU per call, real iPhone/Android push tests.

Prototype work in `F:\projects\Components\receipt-printer\` (outside the repo, not in git):

- `confirm-bottom-up\index.html`: the original design and motion reference. Never edit it.
- `confirm-bottom-up-v4\index.html`: working copy with item details/options and the receipt pager.
- `confirm-bottom-up-v4\final\`: the optimized build (CSS/JS split and minified, idle loops stopped, self-hosted fonts except Open Sans 600, which stays on Google until a local WOFF2 exists; AVIF/WebP images: 24.1 MB to 6.4 MB, first viewport 4.8 MB to 164 KB). Its README lists checklist rows A01-A42 and how each was preserved.
- `perf-notes\ANIMATION_INVENTORY.md`: the 36-entry original checklist. Do not apply its "reduce cart dust particles" idea (changes the look).
- `perf-notes\PAGE_INVENTORY.md`: 69 ordered page points (P001-P069: preloader phases, infinite tape, topics, offers, services order, every section and screen). `perf-notes\GAPS.md`: static comparison of `final` against the original, 0 gaps found.
- `perf-notes\parity\`: the full browser test (Sol-built, never run yet). `run.mjs` (parity + orchestration), `behaviour.mjs` (11 flows), `perf.mjs` (load, taps, scroll smoothness, idle and hidden cost), `test-points.json` (every P and A id mapped; the dry run fails if any id is uncovered), `README.md`. Run it from `F:\projects\Components\receipt-printer` (it loads Playwright and sharp from the repo's `node_modules`): `node perf-notes/parity/run.mjs --dry-run`, then `--confirmed`, filters with `--only`.
- An older bench under `perf-notes\bench\` (partial coverage) is superseded; ignore it.

Superseded 2026-12-11: owner rule (2026-12-10): the original `confirm-bottom-up\index.html` is the ground truth for design AND animation: every section, its content order, the preloader, the tape, every micro-interaction. Optimization may only improve how things run, never remove or change what the user sees. Intentional differences only: item options/details, the on-site Table card, the receipt Table row and Sent/Not sent stamp text, AVIF/WebP markup, fonts.

Owner rule (2026-12-11): the live demo is now the design reference and the Phase 2 scope. That is the customer page on branch `claude/project-thread-yl8kz5` (`workers/phase1-foundation/public/profile-assets/site/`, rebased on the `final-next` prototype on 2026-12-10/11). The `confirm-bottom-up` files are history; never edit them, and do not drop or re-time an animation that the live demo has.

## 5b. Where things stand (2026-12-11)

Work now happens on GitHub branch `claude/project-thread-yl8kz5` (shared demo branch; never push to `main`). Two Claude threads pushed there on 2026-12-11: the customer page thread (site files under `public/profile-assets/site/`) and the owner/staff thread. Tip after the docs update: see `git log`.

- Customer page: ported from `final-next` (home, offers, catalog, footer, cart, windows); Top picks merged into catalog offers; one stored photo file per photo spot; gallery window with up to 14 extra photos; photo viewer with swipe; hero logo view; branch card tap target (Google Maps or an owner https link); pull to refresh with cancel; receipts show the customer's details; up to 99 per cart line; add-ons and combo picks that point at other catalog items; photos tied to choices; cart line photo opens the item window; currency and visitor message wording set by the owner.
- Cart scope (owner decision 2026-12-11): the cart is an order form with order type (delivery, pickup with time, on-site), customer details and a receipt. Delivery/pickup go by WhatsApp, on-site goes to the pager with the guest's name. No stored orders, no payment. See `docs/product/PRODUCT.md` and MIG-10/MIG-18.
- Owner and staff: every feature runs on each branch page, or on the main page when the business has no branches (`domain/operating-pages.ts`); pager devices, Wi-Fi, leads, invitations, catalog categories, live-page link after publish (`PUBLIC_PROFILE_ORIGIN` for hosted), staff Settings, readable URL review.
- Tests: Vitest 712 pass; known local failures are the entitlements image-cap test (fails on older code too) and photo tests that need `F:`. A full E2E run has not been done since 2026-12-07.
- Codespaces setup (`.devcontainer`) starts the local demo.

## 5c. Where things stand (2026-12-16, after Job 8)

Started from the Job 8 handover (browser test of f037e7e7, causes checked at 1ff6a01). Every Job 8 code item is fixed and pushed on `claude/project-thread-yl8kz5`: over-limit save 500; the guest cart re-checks prices and sold-out with the server (409 `prices_changed`, `expectTotalMinor`); scanned order codes priced by name on the server (`domain/order-code-pricing.ts`: preview, 409 `order_flagged`, `confirmFlagged`, `not_on_menu`); no silent cut at 40 lines; the late-push line removed; rounding once over discounted units; the owner picks what stays after a tier downgrade (`/loyalty/keep-staff`); main page archive; bundle offer Arabic fields; staff "Unpublished changes"; HTML 404 page and the /ar and /en redirect; category photos (migration 0048); the item window opens with nothing picked ("Pick your options"; the owner's default choice is gone); live menu update through a static version file `b/<slug>/v` and the lazy `menu-refresh.js` ($0 server cost); guest pages kept at the edge one day and purged on every change (`tests/integration/phase1-edge-purge.test.ts`); the small copy, direction and layout fixes. Owner OKs that day: `cart.js` budget 11250 to 11340 B, and a new `menu-refresh.js` budget entry. Left as designed: the receipt's "Not sent" stamp over the total.

Not verified in a browser yet. Next:
1. Haiku browser test of all of the above, plus the 1ff6a01 title and button editors and the 12px savings line at 390 px. Needs the owner's yes and a test phone number the owner owns (publishing requires a phone; never the +20 100 000 08xx range). Update `tests/e2e/customer-view.spec.ts` addLine, which assumed preselected choices.
2. Production 404: a Cloudflare custom error rule on the R2 host (`infra/cloudflare/README.md`).
3. Then the spec plan: staging PR (merge on the owner's word), staging setup, staging acceptance, speed work, real phones, production.

Local test failures that predate this work: the missing `./tlds/tlds.js` under wrangler in node_modules (real-D1 suites), site-safe-urls, site-tap-areas, owner-photo-pipeline, and the staff-locale and public-journeys browser tests.

## 5d. Where things stand (2026-12-21, owner onboarding wizard)

Branch `claude/quirky-rubin-tz2em6` (session branch, pushed; no PR yet). The owner setup wizard (14 steps) and its AI are built; a live-AI browser run as a real owner reached publish. Open findings, owner decisions in force (GLM medium effort, temperature 0 and 0.05 for copy, cheapest provider, json_schema on copy only, photo matching v4, the logo-first palette rule) and the next steps are in `ONBOARDING_RUN3_HANDOFF.md`. Start there for wizard work.

## 6. Next steps

0. (2026-12-11) The parity steps below compare against `confirm-bottom-up` and are on hold now that the live demo is the reference. Next: a full E2E run on the user's PC, the new acceptance-map rows in `docs/implementation/PHASE_2_ACCEPTANCE_MAP.md`, and the owner's review of the rendered flows.
1. Run the full parity test. The user said yes to the plan (385 scenarios, about 59 minutes, local Chrome) but moved it to a new session; the dry run passed with coverage P 69/69 and A 42/42. Show the dry run once more, get the user's yes in the new session, then run `node perf-notes/parity/run.mjs --confirmed` in the background from `F:\projects\Components\receipt-printer`. It is the harness's first run: if failures come from the test itself, have Sol fix the harness and rerun only the failing scenarios from the same list. Known traps: the preloader blocks taps for about 7.8 s (wait until `elementFromPoint` at the tab bar is inside `.tabbar`); the item window stays open after Add to cart (close via `#sheet-close`); the original has one pre-existing 404.
2. Real gaps go to Sol as fix slices in `confirm-bottom-up-v4\final\src\` (rebuild the minified files), and also in `v4\index.html` if they apply there. Then rerun the failed points, then the full test. Repeat until parity passes everywhere and the speed numbers stop improving.
3. Then port anything changed in `final` to the repo's public site (`workers/phase1-foundation/public/profile-assets/site/`), run `npm.cmd run check:all` with TEMP on C:, and commit.
4. Phase 3 (staging, Cloudflare) when the user opens it.

## 7. Never commit

From the repo root, leave these out of commits: `.agents/`, `.claude/`, `.cursor/`, `.opencode/`, `.gemini/`, `.impeccable/`, `.lavish/`, `.unlazy/`, `.playwright-*`, `.tmp-*`, `.mcp.json`, `*.log`, root screenshots, `tests/ui/**/*.png` screenshots, `design_draft.md`, `opencode.json`, `skills-lock.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml` (the repo uses `package-lock.json`; ask the user about pnpm first). Scan staged changes for secrets before committing. End commit messages with the Co-Authored-By line the session is given.

# Claude orchestrator handoff (current state, 2026-12-21)

Give this file to a new cloud Claude Code session and tell it: "Read docs/runbooks/CLAUDE_ORCHESTRATOR_HANDOFF.md and continue from Next steps." It holds no credentials. It is the single entry point for current state; the other runbooks are detail or history. Older versions (Codex lanes, Windows paths, worktrees, the parity harness, 2026-12-10 to 12-16 state) are in git history: this file at commit `bb3f0fc`.

## 1. Read first

1. `AGENTS.md` (repo rules: read only what the task needs, folder `INDEX.md`, the known-issues index for real bugs).
2. This file.
3. Wizard work: `ONBOARDING_RUN3_HANDOFF.md` (findings P1-P15, onboarding AI decisions, how to run and measure).
4. Road to production: `FINISH_PLAN.md` (ordered slices, Phase 3 table). Its branch notes are as of 2026-12-19.
5. Guest-page speed history: `continuation-prompt-cloud.md` (history only; do not follow its "start from `j10-tpl-int`").
6. Phase order and cost lines: `docs/REBUILD_EXECUTION_PLAN.md` (scale assumption 500 cafés x 600 orders a day, $30/month budget).

## 2. How the owner wants to work

- Reply in English, short and plain: the answer first, then a few bullets. Long material goes in a doc. The owner often writes in Egyptian Arabic.
- Say what was tested and how (unit test, type check, browser, real phone). Never call untested work done.
- Give sizes as small / medium / large. Never estimate in days or minutes.
- Every addition: no regression elsewhere, and nothing heavy on 3G with a 4x-slowed CPU phone.
- Ask first before anything on `main` or `release/production`, Cloudflare production, DNS, port visibility, or anything that adds cost. Small reversible work on the session branch: do it and report it.
- When there is a better way than the owner's idea, say so, with its cost (quota, Cloudflare) and its quality or size effect.
- The guest page must match the live demo in design and motion. Never drop or re-time an animation.

## 3. Roles and testing split (owner, 2026-12-21)

- **Coding session** (Linux cloud, GitHub only). Branch `claude/quirky-rubin-tz2em6`; never push to `main`. Writes code, specs and docs. Runs unit and integration tests, type check, lint and the repo gates itself. It does NOT run browser use, screenshots, screen recordings or UI e2e.
- **Test orchestration session** (a separate cloud session on the owner's subscription):
  - orchestrator: Opus, medium effort. Writes no code. Checks outputs and evidence against the goal, and looks for regression and drift;
  - testers: Haiku, high effort. Run the browser tests, screenshots, recordings and UI e2e. Never edit code.
- **Hand-off to the test session** (one self-contained message):
  - branch and commit sha;
  - how to start the hosts in its own container (it cannot reach the coding session's localhost), with ports (section 6);
  - scenarios, each with a measurable goal;
  - regressions to watch (named screens and flows, budgets, 3G numbers);
  - evidence wanted: viewport screenshots at 390x844, dsf 2, ar-EG and en (fullPage breaks the lazy previews); recordings for motion; request counts and bytes; timings;
  - env vars: set `NEXTAP_EVIDENCE_DIR`, `TPL_EVIDENCE_DIR` and `TPL_CAPTURE_DIR` to a Linux folder (the specs default to `E:\` paths: `tests/e2e/journey-helpers.ts`, `site-templates-helpers.ts`, `site-templates-classic-parity.spec.ts`).
- **Subagents of the coding session** (Agent tool): read-only reading of docs and research go to Haiku, high effort. Hard or risky code (money, security, migrations) goes to Opus, medium. Every brief has a measurable goal, scope, out of scope, the exact files to start from, the gates to run and a short report format.
- Never trust a self-report: rerun the tests and read the diff before committing.

## 4. Decisions in force (do not reopen)

- NexTap is not an ordering system with payment. The cart is an order form (delivery, pickup with time, on-site); delivery and pickup go by WhatsApp, on-site goes to the pager. No payment, no POS.
- Pager: the guest types the table number printed on the table stand (no per-table QR, no list). Confirm sends Web Push to the branch's connected staff devices. Waiters get no login; an owner or manager with `page:edit` connects each device once, and it keeps working after logout. Rate limits run before any database read.
- Pager transport: no polling queues. Staff phones hear of orders by Web Push only. The guest's page has one hibernating WebSocket to the order book from sending an order until it is ready (owner, 2026-12-20 and 22), in place of its status checks, never beside them. Since Phase 3 each page's orders live in its order book, a Durable Object per page (`ORDER_BOOK`, `order-book-object.ts`): keys only, no item, name or number; nightly totals to D1. See `docs/ARCHITECTURE.md`. This replaces the 2026-12-10 "nothing stored, no Durable Objects" wording.
- Pager UI: the receipt pager on the existing receipt design and motion. Only additions: the Table number card, the Table row and the "Sent" / "Not sent" stamp.
- Wi-Fi: details are static (zero requests). Leads go to D1, kept at most 7 days, 2 D1 round trips per submit.
- Crons (`wrangler.jsonc`): `*/5 * * * *` (scheduled publishing, catalog repairs; early-exit probe), `0 * * * *` (Wi-Fi lead expiry), `* * * * *` (bot publish, `cron-schedules.ts`). Up to 5 minutes of scheduling delay is accepted.
- Public delivery: published pages and media from R2 through a Cloudflare custom domain with caching and purge-by-URL. Never `r2.dev`. No Cloudflare Pages project per business. Guest pages are kept at the edge one day and purged on every change.
- Item window: priced options (`priceMinorDelta`), sold out, multi-select with a max, product details. It opens with nothing picked.
- Design reference: the live demo customer page on `claude/project-thread-yl8kz5` (`workers/phase1-foundation/public/profile-assets/site/`). The `confirm-bottom-up` prototype is history.
- Onboarding AI (GLM medium effort, temperatures, cheapest provider, json_schema on copy only, photo matching v4, logo-first palette, prep times): see `ONBOARDING_RUN3_HANDOFF.md`, "Owner decisions in force". Not repeated here.
- Never weaken a check or a budget to make it pass. A budget raise needs the owner's OK.

## 5. Where things stand (2026-12-21)

- Session branch `claude/quirky-rubin-tz2em6` (pushed, no PR yet). The 14-step owner wizard and its AI are built; a live-AI browser run reached publish. Open findings and fixes: `ONBOARDING_RUN3_HANDOFF.md` P1-P15.
- Remote heads on 2026-12-21: demo `claude/project-thread-yl8kz5` 77f9991, `j10-tpl-int` e5b2775, `j10-perf` 411947b, `release/staging` 0268f0a, `main` 230adec.
- **Gap:** this branch has the `j10-tpl-int` content but not `j10-perf` (the 2026-12-18/19 guest-page speed rounds; e.g. `decode.js` budget 417 here against 429 there, and `tests/unit/public-service-worker-photo-wait.test.ts` missing). Checked by file content on a shallow clone. Merge it before guest-page work or the staging PR, then rerun `check:customer-view`.
- **Help center, live lessons and page tours (2026-12-24):** on staging since 2026-12-24 (PR #49, dad77524); not in production. Waiter Help and other shared guest files reach `staging.nextap.services` with the next publish of any page. State, open checks and the list for the screen redesign: `docs/specs/HELP_AND_LESSONS_SPEC.md` sections 9, 10 and 12. After any screen change run `node scripts/help-shots.mjs` (about 8 minutes).
- Staging: `staging.nextap.services` exists (2026-12-18, owner's yes). Production not started.

## 6. Gates and hosts (cloud container)

Setup, once per container:

```bash
node -v                                   # 22, as in CI
git fetch --depth=200 origin claude/quirky-rubin-tz2em6   # the clone is shallow; deepen before ancestry checks
npm ci --no-audit --no-fund
npx playwright install --with-deps chromium   # only where browser files run (test session, tests/ui)
```

- Fast gates: `npm run check:types`, `check:lint`, `check:architecture`, `check:docs`, `check:file-budget`, `check:encoding`, `check:stories`, `check:customer-view`, `check:bundle-budget`.
- Slow gates, in the background with a long timeout: `npm test` (Vitest, about 10 min); `npm run check:all` (the fast gates except `check:bundle-budget`, then `npm test`); `npm run build` (types, both apps, wrangler dry run); `node scripts/release/check-migrations.mjs --since <base sha>` (as CI does).
- Ports: Worker 8787, staff app 4193, owner app 4194, live-AI Worker 8789, demo 5173. One Playwright run at a time.
- CI: `e2e-j10.yml` runs only on `j10-*` branches; nothing runs e2e on `claude/*` pushes, so the test session starts its own hosts.
- Rules: localized text is UTF-8; run `check:encoding` after any Arabic edit. Migrations are append-only. Report pass counts and anything not run.

## 7. Cost guardrails

- AI calls spend only when both `OPENROUTER_API_KEY` and `AI_MODELS_ENABLED=true` are set (`bot/openrouter.ts`); keep them off in unit tests. `max_price` caps the provider price (`bot/openrouter-call.ts`).
- A full live wizard run costs about $0.05 (run 3: 280 calls, $0.0468). Evals (`scripts/menu-eval`, `scripts/photo-eval`) run twice per change. Proposed, not yet an owner decision: ask before a session that would spend more than $1 of AI calls.
- Cloudflare: the read-only `cost-check.yml` runs daily; the budget is under $30/month at 500 cafés x 600 orders a day. No resource, binding or plan change without the owner's yes.

## 8. Next steps

1. Fix `ONBOARDING_RUN3_HANDOFF.md` P1-P8, with P14/P15 waste where cheap; gates green.
2. Merge `j10-perf` into the session branch (section 5 gap); gates green.
3. Hand the UI re-run to the test session (wizard end to end, guest page AR/EN, 3G weak-CPU profile), as section 3 says.
4. Full gates, then ONE PR to `release/staging`. Merge it when Tests is green only if the owner's 2026-12-21 authorisation still holds (ask if unsure). Watch the staging deploy (migration 0054).
5. `FINISH_PLAN.md` Phase 3: staging acceptance, then isolated production (owner's yes).

## 9. Never commit

`.agents/`, `.claude/` (except tracked skills), `.cursor/`, `.opencode/`, `.gemini/`, `.impeccable/`, `.lavish/`, `.unlazy/`, `.playwright-*`, `.tmp-*`, `.mcp.json`, `*.log`, root screenshots, `tests/ui/**/*.png`, `design_draft.md`, `opencode.json`, `skills-lock.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`, evidence folders and keys. The repo uses `package-lock.json`. Scan staged changes for secrets. End commit messages with the Co-Authored-By line the session is given.

## 10. Not verified yet

- Gate durations other than Vitest's "about 10 min".
- Whether `npx playwright install --with-deps chromium` works through the cloud proxy.
- What `release/staging` (0268f0a) contains relative to this branch.
- `CLAUDE.md` still carries Windows notes (TEMP on `E:`, `npm.cmd`, the relay); it changes only on the owner's word.

# Claude orchestrator handoff

Give this file to a new Claude Code session that continues the work. It describes how the work is run, what is decided, and exactly where it stands on 2026-12-10. It contains no credentials.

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

- Run it with Bash `run_in_background: true` (never with a trailing `&`, or you lose the completion notification). Read only the report between `--- codex final report ---` and `--- end report ---`.
- Outside a git repo (the `F:\projects\Components` prototypes) add `--skip-git-repo-check`.
- Read-only review: add `--read-only`. Resume the same run with `--session <thread id>` (printed as "resume with: --session ...") and send only the delta.
- Web lookups inside a run: `--web-search live`.

Every brief must state: exact files, what not to touch, acceptance tests, allowed gates, "no commits, no installs, no git write commands", and terse report format. For any localized text: "write files as UTF-8 only (apply_patch or Node fs with "utf8"; never Set-Content/Out-File without -Encoding utf8), then run npm run check:encoding". Tell runs to use `npm.cmd` / `npx.cmd`.

Known sandbox limit: Codex runs cannot execute Vitest here (EPERM on temp dirs). Tell them not to try; the orchestrator runs the tests itself:

```powershell
New-Item -ItemType Directory -Force C:\nextap-tmp | Out-Null; $env:TEMP='C:\nextap-tmp'; $env:TMP='C:\nextap-tmp'; npx.cmd vitest run <files>
```

TEMP must be on C: (the F: drive is a slow hard disk; Miniflare tests time out there). Full suite: `npm.cmd run check:all` with the same TEMP. Only one Playwright E2E run at a time (ports 4193/4194).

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

## 5. Where things stand (2026-12-10)

Repo branch `NextapCloudflareRebuild` (main branch `beta01`). Not pushed. Commits in this stream:

| Commit | What |
|---|---|
| `e7c564b` | Earlier Phase 2 local work + pager slices 1a (subscription table, owner routes) and 1b (Web Push crypto/sender, guest submit, test ring, rate limits) |
| `440bdeb` | Slice 4: Wi-Fi lead submit in 2 D1 round trips (`POST /api/wifi-forms/:formId/leads`) |
| `756e00b` | Slice 5: two cron triggers |
| `12129a1` | Slice 6: docs (data model, schema decisions, traceability, Phase 3 secret/binding names) |

Full suite was 448/448 after slice 5.

Pager slices left in the repo: slice 2 (guest table entry in the real cart, `workers/phase1-foundation/public/profile-assets/site/cart.js`) and slice 3 (owner "connect this device" and test ring screen in `apps/owner`). Both are UI: they wait for the Phase 2 design checkpoint and must follow the receipt-pager decision above. Phase 3 items: R2 domain/cache/purge, VAPID secrets, rate-limit binding billing, CPU per call, real iPhone/Android push tests.

Prototype work in `F:\projects\Components\receipt-printer\` (outside the repo, not in git):

- `confirm-bottom-up\index.html`: the original design and motion reference. Never edit it.
- `confirm-bottom-up-v4\index.html`: working copy with the new item details and option groups (done, syntax-checked, not yet viewed in a browser).
- `perf-notes\ANIMATION_INVENTORY.md`: 36-entry checklist (A01-A36) of every animation and micro-interaction in the original. Every optimized version must preserve all of them. Do not apply its "reduce cart dust particles" idea (changes the look).
- In flight at handoff time: Sol slice B1, runtime optimization of v4 into `confirm-bottom-up-v4\final\` (CSS/JS split and minified, idle animation loops stopped, transform/opacity instead of layout properties where identical, self-hosted fonts from the repo's `profile-assets/site/fonts`, README with a checklist row per effect). Check whether `confirm-bottom-up-v4\final\README.md` exists to know if it finished.

## 6. Next steps

1. When B1 is done: read its report and README; confirm zero checklist rows were changed; static checks only.
2. Pager in the prototype: resume the B1 Sol session (or a fresh Sol run) to add the receipt pager to BOTH `confirm-bottom-up-v4\index.html` and `final\` exactly as in section 4 (Table number card in on-site cart using `.cart-card`/`.cart-head`/`.cart-detail` patterns; input styled like `.cart-value`, `inputmode="numeric"`, digits only, 1-4 chars; empty table blocks Confirm and focuses the field with the existing Wi-Fi error pattern; receipt gets a `Table` row in `.cf-sums`; on-site stamp text "Sent"; on-site thanks "Request sent. Staff will be with you soon."; keep "Show this to your waiter" as the fallback text). No other visual change.
3. Slice B2, images: the 24 MB `assets` folder. Make AVIF/WebP derivatives at the displayed sizes with `sharp` from the repo's `node_modules` (load it with `require('F:/projects/NextapCloudflareRebuild/node_modules/sharp')`), `<picture>`/`srcset`, explicit width/height, lazy-load offscreen images, keep the first-viewport image eager with `fetchpriority="high"`. Pixel look must stay the same.
4. Before any browser test or benchmark: follow the `web-perf-optimise` skill (`C:\Users\elseh\.claude\skills\web-perf-optimise\SKILL.md`): dry-run the plan, show it, ask the user with the listed options, run only with `--confirmed`. A Haiku visual check of v4/final versus the original at 360-430px is also a browser test: ask first.
5. Then port to the repo's public page following `docs/designs/PUBLIC_PAGE_PROTOTYPE_REBUILD.md` (prototype copied verbatim, pixel-diff checked), in bounded slices.

## 7. Never commit

From the repo root, leave these out of commits: `.agents/`, `.claude/`, `.cursor/`, `.opencode/`, `.gemini/`, `.impeccable/`, `.lavish/`, `.unlazy/`, `.playwright-*`, `.tmp-*`, `.mcp.json`, `*.log`, root screenshots, `tests/ui/**/*.png` screenshots, `design_draft.md`, `opencode.json`, `skills-lock.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml` (the repo uses `package-lock.json`; ask the user about pnpm first). Scan staged changes for secrets before committing. End commit messages with the Co-Authored-By line the session is given.

---
Status: current guidance; story tagging and deterministic coverage checks are active
Owner: NexTap engineering
Supersedes: none
Path globs: ["src/**", "tests/**", "supabase/**", "scripts/**", ".github/workflows/**", "package.json", "package-lock.json", "e2e*.config.ts"]
Topic tags: [testing, e2e, database, security, dependencies, migration]
---

# Testing Guide

This guide selects the smallest useful validation for a change and broadens it when the changed contract, user risk, or deployment boundary requires more evidence. It describes the current Next.js/Supabase system and the planned Cloudflare migration separately. Commands are defined by `package.json` and workflows; update this map when those commands or ownership boundaries change.

## Current Commands

| Command | What it checks | When to use |
| --- | --- | --- |
| `npm run lint` | ESLint across the repository | Changed JS/TS, imports, UI, tests, or structural/config changes |
| `npm run typecheck` | TypeScript project | Shared types, routes, components, config, and before release |
| `npm test` | Vitest unit and route-contract tests | Domain behavior, validation, route handlers, and focused regressions |
| `npm run check:docs` | Required documentation metadata, index registrations, and local index links | Authoritative docs or documentation index changes; required CI gate |
| `npm run check:stories` | E2E test tags, story references, and story coverage metadata | E2E/story catalog changes; required CI gate |
| `npm run check:architecture` | Documented import-direction and client/server boundaries | Module moves, cross-domain imports, or client/server boundary changes; required CI gate |
| `npm run check:file-budget` | Handwritten TS/TSX line budgets with an explicit grandfathered baseline | New or substantially changed source modules; required CI gate |
| `npm run check:dependencies -- --require-audit` | Dependency diff policy and required full-tree audit | Required CI gate; run `npm run check:dependencies` locally for package changes |
| `npm run test:db` | Migrations and SQL/RLS contracts against disposable PostgreSQL | Database migrations, policies, RPCs, constraints, and SQL behavior |
| `npm run test:db:concurrency` | Real PostgreSQL contention, idempotency, and rollback behavior | Transaction, locking, retry, or concurrent mutation changes |
| `npm run build` | Production Next.js build | Runtime, route, dependency, and structural changes; required CI gate |
| `npm run test:e2e -- <files/options>` | Local browser journeys from `e2e.config.ts` | UI journeys and route behavior; select the needed files/tags/targets |
| `npm run test:e2e:hosted -- <files/options>` | Browser journeys against protected Staging | Hosted integrations, deployment behavior, or release acceptance |
| `npm run test:e2e:seed` | Creates synthetic hosted Staging test data | Only in the explicitly authorized isolated mutation workflow |
| `npm audit --omit=dev --audit-level=high` | High/critical production dependency advisories | Current CI gate; rerun for production dependency changes |
| `git diff --exit-code -- package.json package-lock.json` | Detects unexpected manifest/lockfile mutation in CI | Current CI manifest verification |

CI (`.github/workflows/ci.yml`) runs documentation, story metadata, architecture, and file-budget checks; the dependency guard with required full-tree audit; production dependency audit and manifest check; lint, typecheck, all unit tests, SQL contracts, concurrency/rollback checks, production build, then public desktop/mobile smoke journeys. Hosted Staging E2E is in `.github/workflows/hosted-e2e.yml`; it defaults mutations off, requires explicit workflow dispatch to seed and mutate synthetic Staging fixtures, and emits a sanitized summary. Verify workflow code for current behavior before relying on an older handoff.

## Change Routing

| Change surface | Focused checks | Broaden when |
| --- | --- | --- |
| Pure domain helper, schema, or content rule | Owning `tests/unit/` test, then `npm run typecheck` when types cross modules | It changes public/editor contracts or persisted values: add caller and publication tests |
| Next.js route or route-local UI | Route test and relevant E2E story | URL, auth, responsive, media, QR/NFC, or public behavior changes: run affected browser journeys on desktop/mobile as relevant |
| Shared UI or domain module | Owning unit tests and component/story E2E tags | Shared behavior affects multiple routes: run all mapped consumers |
| Auth, ownership, or tenant authorization | Auth/owner unit and route tests plus anonymous/non-owner E2E | Any permission boundary changes: include deny-path and cross-business access cases on local and Staging where supported |
| SQL migration, RLS, RPC, constraint | `npm run test:db` and the affected SQL contracts | Transaction, locking, retry, or rollback changes: add `npm run test:db:concurrency` |
| Media upload, optimization, or delivery | Media unit/route tests plus the upload/rendering E2E stories | Public formats, image derivatives, cache headers, AVIF/WebP, or weak-network behavior changes: add representative browser/device measurements |
| Package/dependency manifests, Node, build, or workflow | Lock consistency, dependency audit, lint, typecheck, unit tests, `npm run build` | E2E runner/browser or runtime changes: list and run a safe focused E2E selection; run CI-equivalent checks |
| E2E config, fixtures, coverage map, or test runner | E2E selection/coverage checker tests and `npx e2e list` for intended selectors | Model/provider, cache, fixture isolation, or report handling changes: verify safe and mutation suites separately |
| Cloudflare Worker/D1/KV/R2 code (planned) | Worker contract tests, D1 schema/migration contracts, R2 artifact/media tests, and targeted local E2E | Warm CDN path, slug/card URLs, purge, rollback, or Menu route composition changes: run affected migration acceptance stories on Staging |
| Documentation-only/read-only work | `npm run check:docs`; `npm run check:stories` when story evidence changes | A requirement or ownership claim changes: reconcile spec, Architecture, Codebook, tests, and current implementation |

Use the lowest row that covers the behavior, then add the checks implied by its broader contract. A test passing locally does not replace required CI or a hosted acceptance gate.

## Story-Based E2E

`docs/specs/USER_ADMIN_STORIES.md` is the behavioral catalog. Keep each stable story ID and its actor, acceptance outcome, product stage (`current`, `active-migration`, `planned`, `blocked`, or `retired`), risk, required environment/fixture, edge cases, and E2E evidence together. A planned or blocked story is visible coverage debt; a skipped test is not a pass.

Tag E2E tests with the story IDs and selection dimensions they prove:

- `story:PUB-02`
- `domain:public`
- `risk:critical` (or `risk:high`, `risk:normal`)
- `env:local` or `env:staging`
- `mutation:read` or `mutation:write`

Tests may carry multiple story tags. Tags organize selection; they do not provide authorization or data isolation. A mutation test must still verify its environment identity, synthetic fixture, explicit mutation opt-in, and deny production/shared targets in code/config.

The E2E runner supports file selection, `--tag`, `--tag-mode all`, `--exclude-tag`, `--grep`, `--target`, `--agent`, `--last-failed`, and `list`. Story and selection tags are present on current E2E registrations; use `npx e2e list` first to inspect selected test-target pairs. `npm run check:stories` validates tag syntax, referenced story IDs, required selection dimensions, and that stories marked covered have a tagged test. It does not assess whether a test's assertions prove the full acceptance contract.

```sh
npx e2e list --tag story:PUB-02 --target mobile
npx e2e run --tag story:PUB-02 --target mobile
npx e2e run --tag domain:cards --tag risk:critical --tag-mode all
npx e2e run --last-failed
```

Today, local and hosted configurations use one worker with desktop (1440x960) and mobile (390x844) targets. The current test suite has 26 top-level E2E files and CI smoke selects `public-journey.e2e.ts` and `quick-actions-layout.e2e.ts`. Story selectors are available now; the checker reports metadata and mapping gaps explicitly, while humans still need to review behavioral depth and assertion quality.

### Selection Policy

| Trigger | Selection |
| --- | --- |
| One route/component behavior change | Mapped story IDs plus the changed module's focused tests; choose viewport based on changed layout/interaction |
| Auth, tenant access, public URL, slug/card, publication, cache, media privacy | All mapped `risk:critical` stories and negative/old-URL cases; local plus Staging when hosted behavior is material |
| Copy or isolated layout change | Relevant story and target viewport/locale; avoid admin mutation coverage |
| Shared contract, database, runtime, dependency, folder boundary, or runner change | Story coverage checker plus all mapped stories/domains and deterministic contract tests |
| Release, migration phase gate, or explicit full regression request | All active stories across required targets/environments; isolate mutations and record environment-blocked cases separately |

A future path selector may map changed paths/topics to story IDs and print a reviewable `e2e list`/`run` command. The current coverage checker validates story metadata and test tags; it does not select tests from a diff. Unknown path mappings must request explicit scope or fail with an actionable message; never silently choose the whole suite. When scope is broad or attribution uncertain, run the affected active domain or ask the owner to choose scope. The full active story suite is a deliberate release/phase gate, not the default for every edit.

### Agent-Driven Journeys

Tests using `agent.act`, `agent.assert`, `agent.waitFor`, or `agent.extract` need a configured AI SDK model and provider authentication. Deterministic tests that use `screen`, `browser`, and `expect` do not. Keep exact URL, state, counts, authorization, headers, persistence, and data-integrity checks in deterministic assertions after model-driven UI actions.

The requested `gpt-6.1-terra` at low reasoning effort is not yet verified as an E2E-supported model/provider combination. Confirm the exact model ID and effort option using the installed runner's model listing and one safe non-mutating fixture after the pinned Node runtime is active. Do not substitute a different model silently. The verified replay cache may reduce repeated action calls, but changed screens/contracts must be run live; never treat replay as proof of backend integrity.

## Codex Session Continuity

The project hook configuration is intentionally untrusted until separately reviewed. When configured and trusted, `SessionStart` loads bounded `AGENT_MEMORY.md` plus a handoff for the same worktree; `PostCompact` restores an explicitly prepared checkpoint; `SessionEnd` finalizes that checkpoint. `PreCompact` does not read or summarize the transcript. Session continuity is therefore explicit, not an automatic transcript summary.

Before a substantial context compaction or when ending a session with unfinished work, prepare a short checkpoint using the session ID supplied in hook context:

```sh
printf '%s\n' '{"sessionId":"SESSION_ID","task":"Foundation implementation","completed":["Docs and quality checks"],"decisions":["Keep project hooks untrusted"],"nextSteps":["Review deferred hook work"],"blockers":[]}' | node scripts/quality/task-checkpoint.mjs
```

Record concise facts and next actions only. The validator rejects credential-like text, oversized fields, unsupported fields, invalid session IDs, and checkpoints from another worktree. The state is local and ignored under `.codex/state/`; it is not committed or treated as an authority over current source or requirements. Do not include transcripts, secrets, private business data, or speculative conclusions.

PostTool changed-file checks and model-assisted Terra review are deferred. They must not be activated until single-edit provenance, matching documentation selection, provider/model support, privacy filtering, cache fingerprints, and failure behavior are implemented and fixture-tested. CI checks and explicit task-scoped validation remain authoritative in the meantime.

## Dependency and Runtime Changes

When `package.json`, `package-lock.json`, Node pins, or package workflows change:

1. Review the exact direct dependency/runtime changes and why they are needed; do not run an unreviewed install command or execute package lifecycle scripts as a substitute for review.
2. Confirm the manifest and committed lockfile agree using a deterministic lockfile check, then use `npm ci` in a clean environment to prove reproducibility.
3. Run `npm audit --audit-level=high` across production and development dependencies for dependency changes; retain the existing production-only audit as its separate CI gate. Report lower-severity advisories and the existing baseline rather than hiding them.
4. Review package provenance, maintenance, license, install scripts, and newly introduced transitive footprint. Automated audit is vulnerability evidence, not proof of supply-chain safety.
5. Run focused affected tests and the build; use full required CI for runtime, framework, or build-chain changes.

The planned dependency-change hook should trigger only when package manifests/lockfiles change. Its fast deterministic checks verify parseability, lock alignment, added/removed direct packages, and unexpected lockfile-only changes. A bounded audit may run with network access; on timeout or unavailable registry, report `not verified` and let CI's networked gate remain authoritative. Never let an agent silently install or upgrade dependencies, auto-fix a lockfile in a hook, or treat a Terra recommendation as authorization. Terra may advise on a proposed package after deterministic evidence is collected; it does not replace npm audit or human review.

The project pins Node `22.23.5` for local and CI consistency. This is a patch update on the Node 22 LTS line and meets `e2e@0.18.0` and `@e2e-dev/web@0.13.0` engine requirements. Confirm the deployed Vercel Node 22 setting during environment setup; `.nvmrc`, `package.json` engines, and CI do not themselves change a Vercel project setting.

## Migration Test Evolution

Keep current Supabase/PostgreSQL tests and stories active until equivalent D1/application behavior is implemented and passes. Do not drop a test because a future design says it will be replaced. Add Worker, D1, KV, R2, CDN, publish/rollback, and Menu-coexistence tests in the same phase that introduces the corresponding runtime boundary. The test catalog must distinguish:

- Existing behavior verified against the current Next.js/Supabase runtime.
- Migration parity verified against both old and new environments.
- New target-only behavior verified after its phase implementation exists.
- Retired behavior removed only after URL/data parity and release gates pass.

The migration PRD's phase acceptance and rollback evidence remain authoritative. Test this repository's actual implementation, and label planned architecture as planned until the code and environment exist.

## Keeping This Guide Current

Update this guide and the story catalog in the same change when a test command, route, runtime, domain owner, fixture, workflow, release gate, actor, or acceptance contract is added, removed, or changes meaning. Register new authoritative specs with `Status`, `Owner`, `Supersedes`, `Path globs`, and `Topic tags` in the docs index. Link test evidence to story IDs; never mark skipped or unavailable evidence as passing. Record a new reusable failure in `docs/KNOWN_ISSUES.md` with the verified cause, fix, and regression guard; label uncertain causes as open rather than guessing.

# Release pipeline (Phase 3 task 1)

Built 2026-12-13. Rules behind it: [Release, promotion and rollback](../../docs/REBUILD_EXECUTION_PLAN.md).

## How code moves

| Branch | Who pushes | What deploys |
|---|---|---|
| `claude/project-thread-yl8kz5` (demo branch) | agent sessions | the public demo only (`public-demo.yml`) |
| `release/staging` | you, by merging a pull request | staging, after the tests pass (`staging.yml`) |
| `release/production` | you, by merging `release/staging` into it | production, after the tests pass and you approve (`production.yml`) |

- **Test gate** (`tests.yml`): migration check, types, unit, integration and screen tests, production build. Any failure stops the deploy before anything changes. It also runs on every pull request into a release branch, as the check named `Tests`.
- **Migration check** (`scripts/release/check-migrations.mjs`): numbers unique and in order with no gaps, and no migration that already ran is changed or deleted (D1 never runs a changed one again).
- **Staging deploy order:** migrations, staff Worker, owner Worker, secrets, then a check that staging answers. The Access sign-in settings are read from the Cloudflare account on each run, so staging never goes out locked.
- **Production** runs only code whose files match a staging deploy that passed. Production itself is Phase 3 task 10; until then the approved job deploys nothing and fails on purpose.
- `main` and `staging` are not used: they still hold the old Next.js app, and Vercel deploys `main` as the live site. Production moves to `main` only at the cutover.

## Your steps in GitHub (once)

Done on 2026-12-14, exactly as below (ruleset `Release branches`, environment `nextap-production`).

Repository Settings, as the owner.

1. **Environment `staging`** (it holds the Cloudflare token): Environments > `staging` > Deployment branches and tags > Selected branches and tags. Keep these rules: `release/staging`, `claude/project-thread-yl8kz5`, and `staging` (the old app's Hosted Staging E2E workflow deploys from `staging` into this environment, so removing it breaks that workflow). Remove any other. No reviewers.
2. **Environment `nextap-production`**: Environments > New environment > `nextap-production`. Tick Required reviewers and add yourself; leave Prevent self-review off; untick Allow administrators to bypass configured protection rules. Deployment branches and tags > Selected > add `release/production` only. No secrets yet (task 10). The name is not `production` because Vercel already uses that name in this repository.
3. **Branch rules**: Rules > Rulesets > New ruleset > New branch ruleset. Name `Release branches`, Enforcement Active, bypass list empty. Target branches > Add target > Include by pattern: `release/staging`, then `release/production`. Tick Restrict deletions, Block force pushes, Require a pull request before merging (required approvals 0, since GitHub doesn't let you approve your own pull request) and Require status checks to pass, then add the check `Tests`. Create.

## Releasing

1. Pull requests > New > base `release/staging`, compare `claude/project-thread-yl8kz5`. Wait for `Tests`, then Merge. Staging deploys by itself.
2. When staging is accepted: New pull request > base `release/production`, compare `release/staging`. Merge, then approve the run under Actions > Production (GitHub emails you).
3. Roll back: Actions > Staging > Run workflow on `release/staging`, action `versions` to list both Workers' versions, then action `rollback` with the staff and owner version IDs to go to (empty: the version before the current one). It rolls back staff, then owner, and checks staging answers. Workers & Pages > the Worker > Deployments > roll back does the same by hand. It never undoes database changes, so migrations only add, and Cloudflare refuses a rollback across a Durable Object class change, so a new class ships one release before the code that uses it.
4. One café's data: Actions > Staging > Run workflow on `release/staging`, actions `backup`, `nightly-totals`, `restore-plan` (read-only) and `restore-apply` (writes, only with `confirm` = the slug). Steps: [RESTORE_ONE_CAFE.md](../../docs/runbooks/RESTORE_ONE_CAFE.md).
5. Cost check (read-only, task 7): `.github/workflows/cost-check.yml` reads the account's usage meters, splits them by resource name into production, staging, demo and other, projects the month's bill and fails when it passes $30 or a meter passes 80% of its included amount, so GitHub emails you. `.github/workflows/timers.yml` starts it each morning; until that file is on `main`, run it by hand or push to the demo branch with `[costcheck]` in the commit message. It reads staging's account; when production moves to its own Cloudflare account (task 10), add a job with production's own read-only analytics token. Backup alarm: Cloudflare dashboard > Manage Account > Billing > Billable Usage > Set Budget Alert.
6. Timers (built 2026-12-15, not on `main` yet): `.github/workflows/timers.yml` is the only file meant for `main`, since GitHub runs timed workflows only there. It holds no app code and starts, on `release/staging` (later `release/production`), the Staging `backup` at 03:00 Cairo, the cost check at 06:15 and `.github/workflows/backup-check.yml` at 07:45. The backup check is read-only: it finds last night's "Staging backup" run, downloads that export to the runner's temp folder, checks it unzips and holds tables, deletes it, and fails (GitHub emails you) when it is missing or broken. `cost-check.yml` and `backup-check.yml` must be on the release branch for the timer to start them. Putting `timers.yml` on `main` waits for your yes: Vercel deploys `main` as the live site, so a commit there may start a Vercel production build unless Vercel's Ignored Build Step skips it. Test the chain before that: push to the demo branch with `[timers-test]` (starts a staging backup and the cost check) and later `[backupcheck]`.

7. Staging hostname (task 6): Actions > Staging hostname, mode `status` or `add`, or a push to the demo branch with `[staging-host-status]` or `[staging-host-add]`; then deploy staging again. Pieces, cache check and rollback: [STAGING.md](STAGING.md#staging-hostname).

## Limits

- Agent sessions act on GitHub with your account, so branch rules cannot tell them from you. Agents are told never to merge or approve; the hard wall for production is its own Cloudflare account (task 10).
- Staging and the demo share one Cloudflare token with full rights on one account, so the demo branch can still reach staging resources. A token of staging's own (secret `STAGING_CLOUDFLARE_API_TOKEN` in a separate environment) or a separate account would close that.

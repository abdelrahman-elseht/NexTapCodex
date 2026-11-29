# Phase 4.5 Scheduler, Recovery, and Alert Evidence

**Run date:** 2026-11-22 UTC<br>
**Scope:** Scheduler retry/deadline reporting, isolated Phase 4.5 resource inspection, local publication recovery tests, and Sentry alert readiness.<br>
**Status:** Local focused checks pass. Hosted scheduler transitions, publication rollback, and alert delivery remain unverified.

## Implementation

The owner scheduler now reports each Cloudflare Cron invocation to a Sentry monitor when `SENTRY_DSN` is configured. A run is marked failed when work is retried, exhausted, or exceeds its transition freshness deadline. The report contains only a random check-in ID, environment, status, and duration. Sentry delivery failures are bounded by a five-second timeout and do not block publication work. Existing D1 retry state and the Cloudflare scheduled handler's `noRetry()` policy remain in force.

Changed paths:

- `workers/owner-service/scheduler.ts`
- `workers/owner-service/sentry-checkin.ts`
- `workers/owner-service/src/index.ts`
- `tests/unit/phase4-5-owner-scheduler.test.ts`
- `tests/unit/phase4-5-sentry-checkin.test.ts`

## Checks

| Check | Result |
| --- | --- |
| `npm test -- --run tests/unit/phase4-5-owner-scheduler.test.ts tests/unit/phase4-5-sentry-checkin.test.ts` | 2 files passed, 20 tests passed |
| `npm test -- --run tests/unit/phase3-publication/recovery/recovery.test.ts tests/unit/phase3-publication/recovery/rollback-route.test.ts tests/unit/phase45-local-recovery-export.test.ts tests/unit/phase1-d1-restore.test.ts tests/unit/phase1-scheduled-backup.test.ts` | 5 files passed, 65 tests passed, 1 skipped (`RUN_PHASE1_D1_RESTORE=1` required) |
| `npx tsc --noEmit` | Passed |
| `npx eslint` on changed source and test files | Passed with two existing unused-function warnings in `scheduler.ts` |
| `npx wrangler deploy --dry-run --config infra/cloudflare/phase4-5-owner-acceptance.wrangler.toml` | Passed. Bindings resolve to the pinned Phase 4.5 acceptance resources. No deployment was performed. |

The local recovery suite verifies retained publication rollback, omission and re-upload guidance for deleted media, rollback audit recording, and restore/export validation. The D1 restore test requiring `RUN_PHASE1_D1_RESTORE=1` did not run. This evidence does not represent an operator recovery exercise against hosted state.

## Hosted Resource Readback

Read-only checks verified account `a401ce0eabf88b4042e48ba94180234b`, Worker `nextap-phase45-acceptance-20261120-1552-bc4f`, D1 database `25ce0b82-84e4-49de-8b43-104e0d41d285`, and Pages project `nextap-phase45-acceptance-20261120-1552-bc4f`. The isolated D1 returned zero scheduled jobs and two publication rows. D1 metadata reported `changed_db=false` and zero written rows. The Worker has only `CLOUDFLARE_PAGES_API_TOKEN` among its secrets. Its latest deployment remains version `4d557ce2-c8d3-44bd-b624-0c494fe8e1c5` at 100 percent traffic.

Sentry project `nextap` returned a newly created monitor with slug `nextap-phase45-owner-scheduler`, ID `1b6054e7-fe5c-4c26-982f-33e7a26c4981`, and status `disabled`. Sentry reported no available Cron seat, so the monitor ignores check-ins. It has no check-ins or alert workflow. The account's existing issue alert is an email action for issue owners, but it is scoped to the existing project issue stream and has no monitor-specific workflow. No alert was delivered. No Worker deployment, secret write, D1 mutation, or Sentry alert mutation was performed.

## Remaining Hosted Evidence

Hosted transition timestamps, retry and deadline behavior, publication rollback with a deleted-media fixture, retained D1 reference export and restore, redacted operator audit review, and alert delivery remain open. Sentry must provide an enabled Cron monitor seat and an alert workflow before a delivery rehearsal can pass. The acceptance Worker also needs its staging DSN configured before scheduler check-ins can be observed there. The production account and customer data were not accessed, and no traffic switch or cutover was performed.

# Full browser run, progress

Commit: 8462298b (branch claude/uiux-refactoring, HEAD at start of run). Read-only run, nothing pushed.
Started: 2026-12-26 ~03:10 UTC (container clock).

## Quick checks (all on 8462298b)
- check:types, check:lint, check:architecture, check:docs, check:file-budget, check:stories, check:encoding, check:customer-view: PASS
- check:bundle-budget: PASS after `npm run build:apps` (it needs dist/). Staff JS 123490 gzip, owner JS 166829 gzip, cover 6068 bytes.

## Browser set
Runner: /tmp/run-e2e.sh; summary: /tmp/e2e-summary.txt (exit code, seconds, file); logs: /tmp/e2e-logs/<name>.log
Browsers: PLAYWRIGHT_BROWSERS_PATH=/tmp/pw-links (1255 names linked to the installed 1243 builds).
Evidence: /tmp/nextap-evidence, TPL_EVIDENCE_DIR=/tmp/tpl-evidence.

Results will be appended below as files finish.

## Full run result (first pass, 44 files, one at a time, --workers=1 --trace off)
Summary: /tmp/e2e-summary.txt. 26 files passed, 18 had failures:
analytics-settings, journey-edge, journey-j1-staff-creates-business, journey-j10-templates-across, journey-j3-tiers,
journey-j4-owner-builds-page, journey-j5-guest, journey-j6-cashier, journey-j8-owner-day2, leads-inbox,
media-real-compression, owner-photo-crop, public-offline, site-templates-guest-page, site-templates-pick,
site-templates-staff, staff-directory, staff-full-journey.
Many failed only at video.saveAs (ENOENT) in journey-helpers.ts:61, so the real result was hidden.

## Second pass: each failing file alone, with a temporary untracked config that turns video off
tests/e2e/tmp-novideo.config.ts (DELETE before finishing). Summary: /tmp/rerun-summary.txt; logs /tmp/e2e-logs/rerun-<name>.log

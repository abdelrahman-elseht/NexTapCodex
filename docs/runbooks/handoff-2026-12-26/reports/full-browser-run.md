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

### Second pass result (alone, video off), 18 files
Passed now: journey-edge (partly, 21 of 23 pass), owner-photo-crop (3 pass), journey-j8 (4 pass), journey-j3 (6 pass), site-templates-guest-page (2 pass), site-templates-staff (2 pass), staff-directory (2 pass), journey-j10 (5 pass), journey-j4 (2 pass), journey-j5 (7 pass), journey-j6 (2 pass).
Still failing: analytics-settings, journey-j1, journey-j3 (1 test), journey-j4, journey-j5, journey-j6, journey-j8 (2), journey-edge (E7, F1), journey-j10, leads-inbox, media-real-compression, owner-photo-crop, public-offline, site-templates-guest-page, site-templates-pick, site-templates-staff, staff-directory, staff-full-journey.

### Check against 24da8a90 (worktree, video off, run alone)
Same failures at 24da8a90: journey-j1 (2 failed), journey-j4 (1), journey-j5 (1), journey-j6 (3), media-real-compression (2), owner-photo-crop (4), public-offline (2), site-templates-pick (1), site-templates-staff (1).
Passed at 24da8a90, failing now:
- analytics-settings: intended. ANALYTICS_SCREEN.md: the old /analytics address moves to Sales "Page presses" (lines 15, 45). Test still expects data-page owner-analytics. Not verified in browser: that the tap-count message shows in Sales.
- journey-j8 "order history CSV" (line 56): test clicks the "All" range; HISTORY_SCREEN.md line 13 says ranges are 7/30/45 days and only Sales keeps "All". Test stale. Its CSV checks were not reached.
- journey-j8 analytics (line 196): same address change as analytics-settings.
- journey-j3 tier 3 and downgrade: strict-mode selector. "Cashier phone" (h1) and new "Cashier phones" (h2, LOYALTY_SCREEN.md approved wording) both match the non-exact name. Test should use exact match. The loyalty lock checks after line 25 did not run.

Known failing at 24da8a90 (from the handoff list, not re-run by me): leads-inbox, journey-edge E7 and F1, journey-j10 (receipt contrast), site-templates-guest-page (Arabic prices at 320/390), staff-directory, staff-full-journey.

### Real bugs found in this run
None confirmed as new. Open items are test staleness (above) and failures that already existed before the redesign.

### Notes
- Video saving: many specs fail at video.saveAs (journey-helpers.ts:61) with ENOENT. Some specs turn video on with test.use, so the no-video config does not stop them. This hides whether their later checks pass.
- journey-j10 fails a different set of templates on each run (olive, sky, grape, menublue, tangerine first; records, sky, garden, grape second). Looks flaky per template.
- journey-edge E7 fails on the cafe's opening hours (order_limit, "Table orders open at 8:00 AM"), so it depends on the clock.
- Cleanup done: temporary config removed, tests/e2e/.playwright-mcp restored, run leftovers removed. Nothing pushed. Working tree clean at 8462298b.

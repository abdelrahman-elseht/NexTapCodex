# Load test

Finds how many orders a second the order path takes, where an order counts as handled only when the cashier's side
received it too. It runs the real order, staff and owner code with the `ORDER_BOOK` Durable Object, on its own copy
(`nextap-loadtest*` only). Application code is not changed.

## Commands

| What | Command | A good result |
|---|---|---|
| Local run: 3 cafes, about 60 orders, about 3 minutes (same for --drop) | `node scripts/loadtest/local.mjs` | Last line `PASS: N accepted, 0 missing, 0 duplicated, 0 wrong, 0 kinds of failure, 0 not confirmed, 0 guests not told` with N about 45 to 75, exit code 0. In the printed report: `cashier screens connected: 3/3`, `reauthorized` above 0 under Connections (the 4001 path ran), and both "no reconnect" and "after reconnect" columns filled. |
| Proof that a loss is caught | `node scripts/loadtest/local.mjs --drop` | Last line `PASS: dropped order <id> is the one the report names as missing`, exit code 0. The report's "Missing, duplicated or wrong" list has that one id, with `missing_screen` and `missing_push`. |
| Very short check that the code runs | `node scripts/loadtest/local.mjs --smoke` | `PASS`, about 10 orders. |
| Short run with 3 real cashier pages, about 7 minutes | `node scripts/loadtest/local.mjs --smoke --pages` | `PASS`; in "Real cashier pages" every id list is `0` and `errors` is empty. |
| Proof that a card that never appears is reported | `node scripts/loadtest/local.mjs --smoke --pages-drop` | `PASS`; "card never shown" lists exactly the id left out on purpose. |
| A screen that was away gets every order | `node scripts/loadtest/local.mjs --away` | `PASS`: the biggest cafe's screen is cut off for 24 s of 30 s of orders; all arrive, some by catch-up and some asked for with `want`, none twice. |
| Proof that catch-up is what saved them | `node scripts/loadtest/local.mjs --away --no-catch-up` | `PASS`: the report gives orders as missing at a connected screen (only the newest 10 are sent as the screen connects). |
| The load split over 2 driver processes, results merged | `node scripts/loadtest/local.mjs --smoke --drivers 2` | `PASS`; the connections table has a row for driver 1 and driver 2, no "NOT A VALID RESULT". |
| A network failure of the test machine is not a limit | `node scripts/loadtest/local.mjs --smoke --drivers 2 --fake-connect` | `PASS`: the step says `INCONCLUSIVE: TEST MACHINE NETWORK` and no limit is named. |
| The report says why a 500 happened | `node scripts/loadtest/local.mjs --smoke --drivers 2 --fake-throw` | `PASS`, naming the two faked throws: an order's `ORDER_BOOK.guard` and a tap's `object: DB.first`. |
| An error from the system is a limit | `node scripts/loadtest/local.mjs --smoke --fake-503` | `PASS`: the step says `limit: N% failed`. |
| A missing driver is said at the top | after a `--drivers 2` run: `rm .wrangler/loadtest/parts/driver-1.json.gz && node scripts/loadtest/merge.mjs .wrangler/loadtest/parts 2` | The second line of the printout starts `**NOT A VALID RESULT.** driver 2 of 2 gave no result`. |

Local runs need `npm ci` and Node 22, use ports 8790 and 8791, write to `.wrangler/loadtest/` (gitignored; wrangler's
logs are `app.log` and `sink.log` there, the report is in `report/`) and contact nothing outside the machine. Run one at a
time.

Hosted runs happen only in `.github/workflows/loadtest.yml`, on a push of branch `claude/beautiful-cannon-uha1a6` whose
head commit message has `[loadtest-small]` (2 drivers, 6 cafes, 2/s for 60 s, no Late or background-tab checks; do this
first), `[loadtest]` (the full plan), `[loadtest-after]` (500 cafes, 16 drivers, 25/s for 90 s, then 40, 50, 75, 100 and
150/s for 120 s each, 3 real pages, no recover, jump or hot cafe; a step cut short is the last) or `[loadtest-why]` (500 cafes, 16 drivers, 25, 30, 35, 40 and 45/s for 90 s and 50/s
for 120 s, no recover, jump, hot cafe or pages). The report is the summary of the `report` job and the `loadtest-report` artifact.
Cleanup is its own job; by hand, with the two Cloudflare variables set: `node scripts/loadtest/cleanup.mjs`.

## Several test machines

One machine cannot hold the connections of the whole run, so a `setup` job makes the copy, 16 `drive` jobs
(`LT_DRIVERS`; 2 for small) each take a share, and `report` merges them (`merge.mjs`).

- Each driver has its own cafes (their screens, guests, pushes and sink inbox) and sends its share, by weight, of every
  phase's rate. The 3 real pages are on the first driver and the hot cafe (the biggest without a page) on the second,
  each with a light share of other cafes (`spread.mjs`).
- All start each phase at the same wall-clock time, agreed by the setup (`LT_START_IN_S`, 420 s after it); each measures
  its clock against the sink's `Date` header. A driver over 10 s late makes the run invalid.
- The repository is public. No job output or artifact carries a secret: keys, tokens and push keys are derived by HMAC
  from the API token and the run id, the addresses are read by each job itself, and result files hold ids, times and counts.
- Connections per driver are bounded: requests go over a keep-alive pool of `LT_POOL` (30) per address, open guest
  sockets are capped at `LT_GUEST_SOCKETS` (200; over it a guest uses the status check, counted in the report).

## Verdicts

Every phase is judged on all drivers together. Counted apart: (a) a request or socket that never got a connection (the
test machine's network), (b) an error answered, or no answer in time over a connection (the system), (c) 429 refusals.

- Over `LT_NET_SHARE` (0.5%) of (a), or of orders missing at a screen that could not reconnect:
  `INCONCLUSIVE: TEST MACHINE NETWORK`, never a limit and never passed; the figures are still shown.
- Else `limit`: any order not at a connected screen, or not pushed, within 30 s; over 1% (b); or over 5% slower than 2 s.
- **NOT A VALID RESULT** at the top: a driver gave no result, stopped early or started late. A step the drivers cut short
  is named on its own line and does not make the other steps invalid.
- Stopping: every driver runs the whole plan, also past the limit; only its own storm stop (over half of its last 15 s
  failed) or caps end it, and a step with over 20% (b) is cut short; neither acts before the step has run 30 s
  (`LT_MIN_STEP_S`). In `[loadtest-after]` a driver starts no step above one it cut short (`LT_STOP_AFTER_CUT`).
- The simulated cashier catches up as the app does (`?c=1`, `want`, `check`) and remembers its orders across reconnects.
  The report gives orders that arrived by ring apart from those by catch-up, and lists each order missing at a connected
  screen with the cafe number and how that screen's connection stood. Missing means it never reached a screen that had,
  or got again, a connection. Duplicated means the app would have rung it twice.

## Why a 5xx happened

For a request with the run's secret, `lab-why.ts` wraps D1, the `ORDER_BOOK` stubs and the rate limiters. A throw is
noted (binding, operation, statement verb and table, error name and message; no values or ids) and thrown on unchanged.
The 5xx carries it in `x-lt-error`; a staff tap over the live connection runs inside the object, so its cause starts
`object:` and comes in the answer's `lt` field. With no binding throw it says `app:` and what the app's error handler got.
The report has the top 15 texts by phase and a line for every 10 s of each phase. Real cashier pages send no secret, so
their 5xx are not explained.

## What D1 spent

For a request with the run's secret, every D1 statement is timed and counted (`lab-cost.ts`): its name (verb, first table,
`+` tables joined, four characters of the text's hash), the operation (order, status, confirm, ready, sockets, stamp),
D1's own time, the Worker's time and rows read and written. `first()` answers no meta, so the lab runs it as `all()` and
returns what `first()` would. It comes back in `x-lt-cost`, or in a socket tap's `ltc` field. The report has the top 20 by
D1 time for each group of phases and how many order reads skipped the menu. Work after the answer (`waitUntil`) and the
order book object's own work outside taps are not counted.

## The full plan

500 cafes (10% big, 60% medium, 30% small, about 600 orders a day on average), a 60-item menu, tier 3 with loyalty.
Guests arrive at random (Poisson), weighted by cafe size: 70% table, 15% pickup, 15% delivery.

| Phase | Rate | Length |
|---|---|---|
| Steps | 12, 25, 50, 100, 200 orders/s | 5 min, then 4, 4, 4 and 3 min |
| Recover | 3/s | 1 min |
| Jump | 3 to 50/s within a minute | 4 min |
| One hot cafe | 90 orders/min on one cafe, the others at 12/s | 2 min |

The limit is the first step with the `limit` verdict. Caps: 150,000 orders, 50 minutes of driving. A phase is marked
driver-limited when a driver's CPU, event loop or send schedule could not keep up.

Every figure can be changed with `LT_*` variables (`config.mjs`).

## Differences from real use

- `lab-entry.ts` lets a request carrying the run's secret name the guest's address, because many guests come from one
  runner (30% of table guests share their cafe's Wi-Fi address). It also wraps the bindings for the section above, and
  the copy has `nodejs_als` for it.
- Pushes go to `sink/`, not to Google's or Apple's push services, so their delay and loss are not measured.
- The copy has no R2, KV, Analytics Engine or cron, assets only for the owner app when pages run, and logs are off. No menu offers, charges or waiter tables.
- `global_fetch_strictly_public` is set so one Worker can reach the sink on the same account.
- Cashiers confirm after 3 to 15 s and mark ready 10 to 40 s later: faster than a real kitchen, so fewer orders wait.

## Real cashier pages

On in the `full` and `small` profiles (`LT_PAGES=3`; `small` skips the Late and background-tab checks). Three of the biggest cafes get the built owner app in Chromium,
signed in as cashier (the first at 1366x768 with a mouse, the others phones), and no simulated cashier confirms for them.
Pushes are decrypted by the sink and handed to each page's service worker (CDP). The report section has, by device:
tap to the first sign on the page (red screen, card in New, or New's count), to card in New only when New was the open tab
(otherwise the card waits for the cashier to come back, which is the test's cashier, not the app), red screen and notification; Confirm and Ready to painted; cancel; long tasks by open cards; missing,
duplicate, returned and wrong cards by id; the Late badge (one order reaches its page about 90 s late); the desktop tab
hidden for 60 s with and without pushes. `orders.jsonl` (`.gz` for `full`) has one line for every order of the run.
The pages' own phases (burst, late, background) are left out of the load totals and the limit.

Differences from a real phone or PC: headless Chromium never hides a tab, so `visibilitychange` is faked in the page
and its service worker; `PushManager.subscribe` is stubbed; sound is recorded as "asked to play", not heard; a freshly
launched app, a sleeping phone and a killed browser are not covered. Set `LT_CHROMIUM` to use another Chromium.

## Cost guard

`guard.mjs`, before a hosted run makes anything: reads the account's use of the last 31 days (`meters.mjs
accountUsage`), estimates this run's, and stops if it would cost more than `LT_MAX_EXTRA_USD` (1) beyond the $5 plan's
included amounts, or if a meter cannot be read (`LT_ALLOW_UNKNOWN_USAGE=1` goes on). `small` only prints. A push whose head
commit message has `[loadtest-usage]` runs only this check for the full plan and makes nothing (`LT_ONLY_USAGE=1`).

`recount.mjs [report folder]` counts the run again from `orders.jsonl` alone and prints it (the workflow runs it after the
load test), with a line that says where it differs from `report.json`.

## Files

`config.mjs` names, guard, settings · `world.mjs` cafes, menu, seed · `spread.mjs` the split over drivers and the phase
times · `net.mjs` pooled requests, counted sockets · `setup.mjs` local and hosted copy · `lab-entry.ts` Worker entry ·
`lab-why.ts` why a 5xx happened ·
`lab-cost.ts`, `cost.mjs` what each D1 statement cost, and the report's table of the dearest ·
`why.mjs` the drivers' 5xx and the 10 s lines · `sink/` push receiver · `push.mjs` push decryption · `cashier.mjs`, `guest.mjs` the two ends · `cookies.mjs` a fake guest's cookies, kept and sent as a browser does · `driver.mjs` one driver's
run · `merge.mjs` all drivers together, the verdicts · `screens.mjs`, `screens-page.mjs` the real cashier pages ·
`screens-report.mjs` the pages' judgement · `cafes.mjs` which cafes get one · `guard.mjs` cost guard · `recount.mjs` second count from the raw orders · `record.mjs`
reconciliation · `report.mjs` JSON and markdown · `meters.mjs` usage and cost · `run.mjs` hosted entry · `local.mjs`,
`local-driver.mjs` local entry · `cleanup.mjs` · `cloudflare.mjs` wrangler and API calls

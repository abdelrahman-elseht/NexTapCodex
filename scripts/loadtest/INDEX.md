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

Local runs need `npm ci` and Node 22, use ports 8790 and 8791, write to `.wrangler/loadtest/` (gitignored; wrangler's
logs are `app.log` and `sink.log` there, the report is in `report/`) and contact nothing outside the machine. Run one at a
time.

Hosted runs happen only in `.github/workflows/loadtest.yml`, on a push of branch `claude/beautiful-cannon-uha1a6` whose
head commit message has `[loadtest-small]` (3 cafes, 1/s, 2 minutes; do this first) or `[loadtest]` (the full plan).
The report is the job summary and the `loadtest-report` artifact. Cleanup by hand, with the two Cloudflare variables set:
`node scripts/loadtest/cleanup.mjs`.

## The full plan

500 cafes (10% big, 60% medium, 30% small, about 600 orders a day on average), a 60-item menu, tier 3 with loyalty.
Guests arrive at random (Poisson), weighted by cafe size: 70% table, 15% pickup, 15% delivery.

| Phase | Rate | Length |
|---|---|---|
| Steps | 12, 25, 50, 100, 200 orders/s | 15 min, then 5 min each |
| Recover | 3/s | 1 min |
| Jump | 3 to 50/s within a minute | 4 min |
| One hot cafe | 90 orders/min on one cafe, the others at 12/s | 2 min |

The limit is the first step with over 1% failed, over 5% slower than 2 s to the cashier's screen, or any order not at the
cashier (screen or push) within 30 s. Steps stop rising there and the other phases still run. Caps: 150,000 orders,
50 minutes of driving, abort on an error storm. 429 answers are counted by reason, apart from failures. A phase is marked
driver-limited when the runner's CPU, event loop or send schedule could not keep up.

Every figure can be changed with `LT_*` variables (`config.mjs`).

## Differences from real use

- `lab-entry.ts` lets a request carrying the run's secret name the guest's address, because all guests come from one
  runner (30% of table guests share their cafe's Wi-Fi address).
- Pushes go to `sink/`, not to Google's or Apple's push services, so their delay and loss are not measured.
- The copy has no R2, KV, Analytics Engine or cron, assets only for the owner app when pages run, and logs are off. No menu offers, charges or waiter tables.
- `global_fetch_strictly_public` is set so one Worker can reach the sink on the same account.
- Cashiers confirm after 3 to 15 s and mark ready 10 to 40 s later: faster than a real kitchen, so fewer orders wait.

## Real cashier pages

On in the `full` and `small` profiles (`LT_PAGES=3`). Three of the biggest cafes get the built owner app in Chromium,
signed in as cashier (the first at 1366x768 with a mouse, the others phones), and no simulated cashier confirms for them.
Pushes are decrypted by the sink and handed to each page's service worker (CDP). The report section has, by device:
tap to card, red screen and notification; Confirm and Ready to painted; cancel; long tasks by open cards; missing,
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

`config.mjs` names, guard, settings · `world.mjs` cafes, menu, seed · `setup.mjs` local and hosted copy ·
`lab-entry.ts` Worker entry · `sink/` push receiver · `push.mjs` push decryption · `cashier.mjs`, `guest.mjs` the two ends ·
`driver.mjs` phases and the limit · `screens.mjs`, `screens-page.mjs` the real cashier pages · `cafes.mjs` which cafes get one ·
`guard.mjs` cost guard · `recount.mjs` second count from the raw orders · `record.mjs` reconciliation · `report.mjs` JSON and markdown · `meters.mjs` usage and
cost · `run.mjs` hosted entry · `local.mjs` local entry · `cleanup.mjs` · `cloudflare.mjs` wrangler and API calls

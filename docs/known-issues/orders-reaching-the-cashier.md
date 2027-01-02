# Orders reaching the cashier: open problems

Collected 2026-12-31. Paths are under `workers/phase1-foundation/src/` unless said.
Problems 1 to 7, 11 and 12 were fixed the same day in code, not yet deployed or tried on real phones ([how](../specs/ui-refactor/UNRUNG_ORDERS.md#catching-up-a-screen-that-connects-2026-12-31)). The "When", "Cause" and line numbers below describe the code before that fix. 8 to 10 are open.
Proof for 1 to 4 and 6: `npx vitest run tests/integration/phase1-order-vanish.test.ts`.

| # | Problem | When | Cause | Status |
|---|---|---|---|---|
| 1 | Order lost to the cashier | Push accepted, phone unreachable over 5 min, no staff screen open | One push success means nothing is held (`routes/pager.ts:323`); push TTL 300 s (`domain/pager-push.ts:135`); nothing kept with no screen (`order-book-unrung.ts:54`) | Fixed: named on the next connect (tested: 6 and 60 min). Before: tested |
| 2 | Orders lost to the cashier | Connection dies silently, phone back after more than 5 min | Kept 5 min only (`domain/staff-ring.ts:11,46`); a send to a dead socket is never acknowledged (`order-book-unrung.ts:63-64`) | Fixed: same (tested). Before: tested |
| 3 | Second phone still lists a confirmed order | Confirmed over 5 min after it rang, with a newer order in between | Screens are told only while a held or ring row exists (`order-book-unrung.ts:101-105`) | Fixed: every open screen is told; a phone that was away asks on connect (tested). Before: tested; that the open app keeps showing it is from reading `apps/owner/screens/counter/orders/use-orders.ts:70-72` |
| 4 | Second phone never gets the order's lines | Order rang no phone, two cashier phones | The first "saved" deletes the content for all (`order-book-unrung.ts:118`, `domain/order-held.ts:22`) | Fixed: the second phone is named the order and asks for it (tested). Before: tested |
| 5 | A phone whose own push failed gets nothing held for it | Another phone's push was accepted | `domain/pager-push.ts:97` returns on any delivery | Fixed: same way as 1, on its next connect (no separate test). Before: read only |
| 6 | A PC (or phone) without notifications never shows orders that came while its tab was hidden, even back within a minute | Page hidden or minimised, no other staff screen open, another phone's push accepted | The app closes its connection when hidden (`apps/owner/unrung/live.ts:116-121`); with no screen connected the order is not kept for one that comes back (`order-book-unrung.ts:54`) | Fixed: caught up when shown again (tested with a faked hidden state; confirm on a real PC). Before: seen on a real page in Chromium with a faked hidden state; confirm on a real PC |
| 7 | "Late" on the ringing (red) screen counts from the order's arrival, not from when the guest sent it | The order reached the page late | `apps/owner/counter-ring/store.ts:251` sets `at: now`, read by `cashier-ring.tsx:189`; the New tab counts correctly | Fixed: Late counts from the sent time (unit test). Before: seen on a real page: sent 75 s earlier, New said Late at 75 s, the ringing screen at 135 s (1 minute setting) |

### 13. A confirmed order on no tab after a reload (found and fixed 2027-01-02)

- **When:** the cashier's page reloads or closes just after the reply to Confirm or Ignore (8 of 10 immediate reloads in a local browser). The server had the confirm; only that phone lost sight of the order.
- **Cause:** the ring's list (localStorage) was kept as answered before the order history (IndexedDB) had the order's state, and nothing asked again about an answered order.
- **Fixed:** the answer is kept only after the history's write (`markOrderAnswered` in `apps/owner/counter-ring/store.ts`). A phone already in that state asks the server once as it opens (`lostAnswer` in `apps/owner/screens/counter/orders/tabs.ts`), for as long as the ring's list keeps the order: 12 hours, the last 30 orders.
- **Proof:** "a reload the instant a Confirm's reply comes" in `tests/e2e/journey-j6b-cashier-orders.spec.ts`; `tests/ui/owner/cashier-live-answers.test.tsx`. Not tried on a real phone.

Effects of 1 and 2: the guest keeps seeing "Waiting for the restaurant to confirm"; only the owner's History has the order; no Late badge, as the phone never had it; scanning the guest's code answers "already" and brings nothing (`routes/owner-counter.ts:274`).

Fix for 1, 2, 4, 5 and 6: on connecting, the server names the orders still waiting and the phone asks for those it lacks, built from each order's own row (no extra row per order). For 3: every open screen is told when any order is answered.

Not covered: real phones and push services, delivery, pickup and booked orders.

## From the load test

Proof for 6 and 7: `node scripts/loadtest/local.mjs --smoke --pages`.

To watch, not a fault yet: a new order on a staff connection older than 60 s makes the screen sign in again first (close code 4001). Small hosted run, 1 order a second: tap to screen 0.43 s usual without it, 1.1 s with it, 1.7 s worst, none lost.

To watch, not explained yet: some orders reached the ringing screen about 5.3 s after the guest's tap, though their card was in New within 0.1 s (local run, 3 pages, both runs).

First full run on Cloudflare (Actions run 53000339473, 500 cafes, 23,054 orders sent from one machine): **no valid limit.** 4,876 orders never got a connection (`ETIMEDOUT`), while every accepted order had its notification accepted, none came twice or wrong, and the answer time stayed at 0.4 s usual. The likely cause is one machine holding too many connections; not proven. Do not read its "limit at 12/s" as the system's.

What that run does support:

- 736 accepted orders never reached a simulated screen whose connection had dropped and could not come back in time. Their notifications were all accepted, so this is problems 1 and 2 at scale: a screen that reconnects is not told what it missed.
- Problem 6 again, on the deployed copy: 3 of 3 orders never shown on the desktop page without notifications, 3 of 3 shown with them.
- 25 or more open cards on a page (up to 160 on the desktop one): Confirm to painted 28 ms at most.
- Card times on the real pages (up to 22 s) were the test's own fault: it counted a card as late while New was not the open tab. Corrected; a small run on Cloudflare then showed 116 of 116 orders on 3 real pages within 1.4 s.

### Second full run: the system's limit (Actions run 53016567869, 500 cafes, 16 machines, 36,827 orders)

| Orders a second, all cafes together | Result |
|---|---|
| 12 and 25 | Passed: 9,591 of 9,591 accepted and shown, slowest 2.5 s |
| 50 for 4 minutes | 1,473 of 11,971 orders (12%) answered `500 internal_error` |
| Jump from 3 to 50 | 1,175 of 10,477 (11%) answered 500 |
| 100 and 200 | Stopped by the test after a few seconds: over 20% answered 500. No exact figure from these |
| One cafe at 90 a minute, others at 12 a second | Passed, nothing refused |

The report's "not a valid result" is about the 100 and 200 steps only; all 16 machines ran the others in full. Accepted orders stayed fast (0.36 s usual to the screen at 50 a second), so the app fails quickly and does not slow down first. None of 33,287 accepted orders missed its push, came twice or was wrong.

Problems it adds (found, not fixed):

| # | What happens | Evidence | Cause |
|---|---|---|---|
| 8 | Somewhere above 25 orders a second in total, about 1 order in 8 is refused with a 500 | Above, and the cause-finding run below | One D1 database for every cafe: `D1 DB is overloaded. Too many resources consumed within a 10 second window` |
| 9 | In the same overload the cashier's Confirm (640) and Ready (179), and the guest's status check (2,806), also answered 500 | Table "Correctness" | Same |
| 10 | In the same overload 556 stamps failed on confirmed orders | `stamp_stamp_failed` | Same; whether a stamp is given later is not checked |
| 11 | 112 accepted orders never reached a screen that was connected again; all their pushes were accepted | 61 at 50 a second, 51 in the jump, none at 25 or below | Likely problems 1 and 2: the screen's reconnect was refused with a 500, and it is not told later what it missed |

Problem 6 was seen again (3 of 3). Not explained: one of the 16 machines had about 125 connections reset, spread over nearly every phase, no other machine did; it did not happen in the next run.

### Cause-finding run (Actions run 53026796245, 500 cafes, 16 machines, 21,248 orders, no real pages)

| Orders a second, all cafes together | Orders refused | Other 500s (guest checks, Confirm, Ready, sockets, stamps) |
|---|---|---|
| 25, 30, 35 (90 s each) | 0 of 8,125 | None |
| 40 | 0 of 3,534 | First ones: 26 guest status checks, 3 stamps |
| 45 | 299 of 4,053 (7%) | Many, in every 10 seconds |
| 50 | 483 of 5,536 (9%) | Many. 4 of 16 machines cut this step short |

So the first errors come at about 40 orders a second and orders are refused by 45. All 15 most common errors are the D1 message above (13 rarer ones were not looked at). The reads it hit, most often first: `slug_registry` (guest status and sockets), `page_sections` and `business_pages` (order), `counter_locks` (Confirm, Ready, sockets), `owner_sessions`. The order book objects kept up; the shared database did not. The whole run read about 40 D1 rows an order, so what to cut is probably the number of D1 queries for each order, tap, status check and connection, not their size (not measured).

| # | What happens | Evidence | Cause |
|---|---|---|---|
| 12 | Without any overload, 3 of 2,250 accepted orders at 25 a second never reached a connected screen; their pushes were accepted | Cafes 75, 270 and 313, on more than one test machine, no network failure. All in the first step; none at 30, 35 or 40, and none of 9,591 at 12 and 25 in the run before | Not proven. Read in the code, not reproduced: in `order-book-unrung.ts` `connect()`, `this.rang ??= await anyRing(...)` can overwrite a `true` set by a `ring()` running at the same time, and that `ring()` sends only to the sockets it listed earlier, so a screen that signs in again at that moment gets the order from neither. Write a failing test first |

### After the fixes (2026-12-31 and 2027-01-01, 500 cafes, 16 machines, 3 real pages)

| Orders a second | First fixes (run 53058286680, 15,474 orders) | Fewer D1 calls (run 53071130309, 27,328 orders) |
|---|---|---|
| 25 | Passed | Not run |
| 40 | 4 of 4,871 refused, 6 accepted never on a connected screen | Passed |
| 50 | 844 of 6,060 refused (14%), 121 never on a connected screen | Passed |
| 75 | Cut short, about a third refused | **Passed: 6,782 of 6,782 accepted and shown, slowest 1.8 s** |
| 100 | Not started | 948 of 8,751 refused (11%), from its 10th second |
| 125 | Not run | Cut short, a quarter refused |

- **The limit is the number of D1 calls, not their size** (one batch is one call). Calls for each accepted order, with its taps and checks: about 9.5 before, about 4.3 after (refused attempts included). The first run began to fail at about 380 calls a second, the second passed about 320 and failed at about 430, while D1's own query time is about a tenth of the clock. What is left: the order 1.6, Ready 1, Confirm with its stamp 1.5 (half the orders), connections 0.1.
- **The isolate memory of menus does little on Cloudflare:** 4% of order reads skipped the menu in both runs. Each isolate starts empty.
- **No accepted order was missing at a connected screen** in the second run, in overload too (132 in the first). None came twice, wrong or without its push.
- Above the limit, Confirm (313), Ready (300) and stamps (243) still fail with the D1 message. Problems 8 to 10 stay, from a higher rate.
- The real pages listed 65 of 572 orders as "did not ring" and guest cancels up to 35 s late. Both were the test's own way of counting: it looked for the name on the red screen (which hides names behind "+N more") and for sound when the card appeared (late when another tab was open). Repeated locally with up to 161 open cards: the old rule named 10 of 308 orders, and all 10 had rung within 5 s. Cancels showed within 42 ms with New open. The rule is corrected; the hosted run was not repeated.
- Not explained: 1 of 330 orders in that local run, and 2 of 572 in the hosted one, showed no notification on a page. Each was on the page.

Fix status:

- **11:** fixed with 1 and 2: a screen that connects again, however late, is named what it missed. Under load: 3,183 orders arrived that way in run 53071130309.
- **Seen again in a later load run** (accepted orders, never on a connected screen, not named on reconnect): one proven way is that the read of the page's phone list failed while the push's own read went through, so the order got no ring and no `ring` column. Fixed: it then rings every screen of the page and catch-up names it (`tests/integration/phase1-staff-ring-no-phones.test.ts`). Under load after that fix: none missing in 25,423 accepted orders.
- **12:** the race was reproduced in a unit test (`tests/unit/staff-ring.test.ts`, with a stand-in that delays the order book's reads) and is gone: `ring()` now writes and awaits nothing, and the connect reads the order's row. In the real order book object nothing is likely to run between those two reads, so it is **not proven** that the race lost those 3 orders. Whatever did, a screen that connects again is now named them; a screen that stays connected and is never sent an order would not be. Watch for it in the next load run.

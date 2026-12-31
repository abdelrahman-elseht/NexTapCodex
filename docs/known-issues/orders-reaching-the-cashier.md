# Orders reaching the cashier: open problems

Collected 2026-12-31 for one later fixing job. Nothing here is fixed yet. Paths are under `workers/phase1-foundation/src/` unless said.
Proof for 1 to 4: `npx vitest run tests/integration/phase1-order-vanish.test.ts`. A test named "today: ..." records the fault and passes while it exists; the fix turns it round.

| # | Problem | When | Cause | Status |
|---|---|---|---|---|
| 1 | Order lost to the cashier | Push accepted, phone unreachable over 5 min, no staff screen open | One push success means nothing is held (`routes/pager.ts:323`); push TTL 300 s (`domain/pager-push.ts:135`); nothing kept with no screen (`order-book-unrung.ts:54`) | Tested |
| 2 | Orders lost to the cashier | Connection dies silently, phone back after more than 5 min | Kept 5 min only (`domain/staff-ring.ts:11,46`); a send to a dead socket is never acknowledged (`order-book-unrung.ts:63-64`) | Tested |
| 3 | Second phone still lists a confirmed order | Confirmed over 5 min after it rang, with a newer order in between | Screens are told only while a held or ring row exists (`order-book-unrung.ts:101-105`) | Tested; that the open app keeps showing it is from reading `apps/owner/screens/counter/orders/use-orders.ts:70-72` |
| 4 | Second phone never gets the order's lines | Order rang no phone, two cashier phones | The first "saved" deletes the content for all (`order-book-unrung.ts:118`, `domain/order-held.ts:22`) | Tested |
| 5 | A phone whose own push failed gets nothing held for it | Another phone's push was accepted | `domain/pager-push.ts:97` returns on any delivery | Read only |
| 6 | A PC (or phone) without notifications never shows orders that came while its tab was hidden, even back within a minute | Page hidden or minimised, no other staff screen open, another phone's push accepted | The app closes its connection when hidden (`apps/owner/unrung/live.ts:116-121`); with no screen connected the order is not kept for one that comes back (`order-book-unrung.ts:54`) | Seen on a real page in Chromium with a faked hidden state; confirm on a real PC |
| 7 | "Late" on the ringing (red) screen counts from the order's arrival, not from when the guest sent it | The order reached the page late | `apps/owner/counter-ring/store.ts:251` sets `at: now`, read by `cashier-ring.tsx:189`; the New tab counts correctly | Seen on a real page: sent 75 s earlier, New said Late at 75 s, the ringing screen at 135 s (1 minute setting) |

Effects of 1 and 2: the guest keeps seeing "Waiting for the restaurant to confirm"; only the owner's History has the order; no Late badge, as the phone never had it; scanning the guest's code answers "already" and brings nothing (`routes/owner-counter.ts:274`).

Proposed (not approved) fix for 1, 2, 4 and 5: on connecting, the server names the orders still waiting and the phone asks for those it lacks; the content is already on each order's row, so no extra row per order should be needed. For 3: tell every open screen when any order is answered.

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

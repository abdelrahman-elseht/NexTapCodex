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

Effects of 1 and 2: the guest keeps seeing "Waiting for the restaurant to confirm"; only the owner's History has the order; no Late badge, as the phone never had it; scanning the guest's code answers "already" and brings nothing (`routes/owner-counter.ts:274`).

Proposed (not approved) fix for 1, 2, 4 and 5: on connecting, the server names the orders still waiting and the phone asks for those it lacks; the content is already on each order's row, so no extra row per order should be needed. For 3: tell every open screen when any order is answered.

Not covered: real phones and push services, delivery, pickup and booked orders.

## From the load test

None yet.

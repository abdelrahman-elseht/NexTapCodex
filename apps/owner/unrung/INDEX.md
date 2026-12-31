# Orders over the staff's live connection

Orders that rang no phone, ringing a new order on an open screen ahead of its push, catching a screen up on the orders still waiting when it connects, and a customer's "I got it" as they tap it. The staff apps' side of [docs/specs/ui-refactor/UNRUNG_ORDERS.md](../../../docs/specs/ui-refactor/UNRUNG_ORDERS.md). The Worker's side is in `workers/phase1-foundation/src/` (`order-book-unrung.ts`, `order-book-staff-calls.ts`, `domain/order-held.ts`, `domain/staff-ring.ts`, `domain/order-catch-up.ts`, `routes/order-live-staff.ts`).

| File | Owns |
| --- | --- |
| `state.ts` | The live connection's messages and the list of waiting orders (pure); the owner's 3-minute wait |
| `live.ts` | The one WebSocket: open only while the app is on screen, pinged so a dead line is replaced within half a minute, growing waits, no polling; stops after a refusal |
| `line.ts` | Staff's order taps (Confirm, Ready, the check, Cancel, stamps) over the same WebSocket, and the plain request whenever it cannot carry one |
| `catch-up.ts` | On each connect: asks for the waiting orders this phone does not hold, 10 at a time, and how those it still shows as new stand |
| `keep.ts` | Hands a held or a new order to `public/pager-sw.js`, which saves it in order history like a push |
| `opened.ts` | The orders the owner opened on this device, so the window does not return for them |
| `use-unrung.ts` | Joins those above; the cashier sends "saved" |
| `busy.ts` | Whether staff are in the middle of something (a field in use, typing not yet saved, a dialog, a recent tap), so the window waits |
| `window.tsx` | The one window, the small line, when each shows, and the ring while it is open |
| `words.ts` | Their words in English and Arabic |
| `cashier.tsx` | The cashier phone's wiring (`screens/counter/cashier-work.tsx`) |
| `owner.tsx` | The owner app's wiring (`workspace.tsx`) |

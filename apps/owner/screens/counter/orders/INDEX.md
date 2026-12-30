# Cashier phone: Orders

Parent: [cashier mode](../INDEX.md). The New, Making, Ready and Later tabs (Later: orders booked for a time, `../../../later/`; shown while there is one). One order is open at a time, the others are rows. Confirm, ignore, ready, cancel, stamp and group steps are the ones the order card uses (`../../order-card-state.ts`). The one read of its own is the rest of an order too big for its notification (`../../whole-order.ts`), for the open order only.

- `tabs.ts`: which tab each order is in, from the ring's lists, the phone's order history, what this screen did, held answers and an opened link. An order is in one tab at most. Ready ends with the orders the customer says they have ("I got it"): their own heading, 5 minutes, "Not picked up" or "Remove now".
- `held-answer.ts`: Confirm and Ignore are held 5 seconds for Undo; sent early by the next answer or a flush; never sent twice; a failed send stays with its reason. `answers.ts` sends them (`keepalive`), records the reply and flushes on a hidden or closing page. An unsent answer is only in memory, so after a reload the order is unanswered.
- `session.ts`: what this screen did to orders, and the notices for the foot. `use-orders.ts`: reads the history (again every 20 s, and at once when `public/pager-sw.js` says it kept an order that rings nothing), re-checks, and runs the background check for orders only the history knows.
- `orders-page.tsx`: the tabs and the two columns from 900px. `new-order.tsx`, `made-order.tsx`: the open order in New, and in Making and Ready. `open-parts.tsx`, `order-rows.tsx`: heading, items, Details; the other orders as rows.
- `notice-text.ts`: the words of a notice, shared with the red screen. `requests.ts`: the Ready, stamp and group requests for one open order. `words.ts`: English and Arabic lines. `show.ts`: "show this order" from the ring to the page.

Tests: `tests/unit/cashier-held-answer.test.ts`, `tests/unit/cashier-order-tabs.test.ts`, `tests/ui/owner/cashier-orders-page.test.tsx`, `tests/ui/owner/cashier-picked-up.test.tsx` (in a browser), `tests/e2e/journey-j6b-cashier-orders.spec.ts`.

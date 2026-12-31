# Cashier mode (the cashier phone)

Parent: [owner screens](../INDEX.md). The whole screen a phone locked to cashier mode shows instead of the owner app. Spec: `docs/specs/ui-refactor/CASHIER.md`. The Orders page is in [`orders/`](orders/INDEX.md).

- `cashier-app.tsx`: the outer shell only: lock and state load, "used by another account", sign-in, leaving with a manager PIN, the header. `sign-in.tsx` holds the sign-in and leave panels, `pin-pad.tsx` the on-screen PIN keys, `problem.ts` the error words and clock.
- `cashier-work.tsx`: the signed-in screen. Three pages (Orders, Stamps, More), which order is open in which tab, `#order=` links, and the early send of a held answer on page change, sign out and leave. `header.tsx` is the name, table, café and ring state (opens More); `bottom-bar.tsx` the fixed foot: Undo, failed send with Try again, notices, "new orders came" and the three page buttons. It reserves its own space, so it covers no button.
- `status-lines.tsx` over Orders: alerts off or ring off (one line), and orders stopped with Change. `use-alerts.ts`, `use-stops.ts` read them; `use-stamps.ts` holds the Stamps page's state and requests, so it survives a change of page.
- `stamps-page.tsx`: stamp by phone number, undo, free item, first name, the free-item code scan and "How stamps work" (`stamp-help.tsx`); `card-panel.tsx` draws the found card, with `card-manager.tsx` for what needs a manager: a cashier cannot give the free item by the number alone (they scan the customer's code, or a manager gives it), and "Clear this customer's PIN". With loyalty off (tier 2) there is no Stamps page at all.
- `more-page.tsx`: Stop orders, Sold out today, Alerts and ring, Language, Help, Change cashier, Leave cashier mode.
- `sold-out-page.tsx`: Sold out today (the live menu, one worded button per item, search, the Undo line); `use-sold-out.ts` reads and saves it.
- `free-code-scan.tsx`: the free-item code scan (rear camera; `qr-reader.ts` reads it, and reads one photo where the camera was refused). `camera-help.tsx`: the steps to allow the camera, for the phone in hand. `order-code-scan.tsx`: the scan of a customer's order code (`NXO1:`), then Send to the kitchen. `share-card.tsx`: the WhatsApp message button. `counter-api.ts`: the requests (`keepalive` for a send that must survive a closing page).
- `staff-setup.tsx`: `/owner/staff`, which turns a phone into a staff phone (not part of cashier mode's screen).
- `staff-place-list.tsx`: that screen's list of businesses when there is more than one, with a search box above 7 names and buttons by type of business.

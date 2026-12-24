# Order history page

Purpose: What the owner chose for Order history (O-60 to O-65): where the numbers come from and the shape of the page.

Boundary: A choice, not built. Today's page: `apps/owner/screens/order-history.tsx` and `apps/owner/order-history/`; its elements are in [the owner inventory](inventory/ownerhome.md), section 10, and nothing there may be lost.

## Chosen on 2026-12-24: the list stays on each phone, the server keeps daily sales money

- The order list stays on the phone that received the order. NexTap stores no guest name, number or items for it.
- The server adds each day's sales money to the counts it already saves, so every owner phone sees the day's money and counts.
- Keeping every order on the server was shown and not chosen.
- Money starts the day it is built; past days cannot be recovered.

## Page, as drawn with the choice

- Title, then Today, 7 days, 30 days, All. The chosen one is dark with white text.
- The money large, one line under it: whole café, orders, cancelled, ignored.
- "Orders on this phone": one quiet line each (table or order type and name, items, amount, time). Cancelled and ignored ones are grey and say so.
- A short line "Saved only on this phone. Download to keep a copy.", then one large button, "Download orders".
- On a phone that received none: the totals, then "This phone got none of them" and that the list stays on the phones that rang.

## Proposed, not yet answered

- A pressed line opens in place (items, note, total, "Open order" to the [one-order screen](ORDER_SCREEN.md)), one at a time.
- "Clear history on this phone" as red text at the end of the list, away from Download.

## Build notes, from reading the code, not run

- Keep the order's total on its existing order book row (`domain/order-book.ts`) and add the money to the nightly `page_order_days` row, so an order needs no extra write. Today's total is read when the page opens.
- The total that row is given today leaves out the delivery fee (`stampTotalMinor`), and an order with no server price has none: decide what sales money includes and say it on the page.
- This needs a database migration. None is written or applied.

## Not decided

Saving customers and their orders, to show best sellers: the owner asked what it would cost; it is being priced separately. One database change may cover both, so this page's build waits for that answer.

## Not drawn, must still have a place

The advice and warnings of today's keep notice (iPhone browser tab, storage blocked, last download, whether the phone agreed to keep the orders), Share, delivery and pickup lines with Chat and Call, "Show more", the empty and failed states, and the clear question. Today's range buttons also show in the wrong order (7 days, 30 days, Today, All): fix with this page. Help lessons change with it.

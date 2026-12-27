# Sold-out fixes (handoff section 7 A, items 2, 3, 7), 2026-12-25

Pushed to claude/uiux-refactoring as 8fcdb921. Not tested by a second session.

- Item 2 (offline): no product bug, no code change. `openCounterPhone` answers the app through `page.route`, which
  `setOffline` does not cut, so the press reached the server. With the request aborted
  (`route.abort("internetdisconnected")`) the row says "No internet. It was not saved. Press again." and the server is unchanged.
- Item 3: the cashier's PUT now takes only an item on the cashier's list (hidden or gone: 404 `catalog_product_not_found`).
- Item 7: a line the page knows is sold out dims Confirm; a tap says "Sold out: <item>" and sends nothing until removed.
  A page that does not know yet behaves as before (server 409 or `not_orderable`).
- cart.js is now 11,870 of 11,870: no room left. To make room, a few statements were shortened (input.min, transitionend,
  isOnsite, the pickup row's reveal, the hint lookup).

To test: guest cart in EN and AR (table, delivery, pickup; one and all lines sold out; item back on sale while open),
pickup picker scroll, deleting the last cart line, pickup min time.

## Round 2: sold out before the guest page has read it (P-A in cashier-test.md)

Pushed as 8eb76d28. Server only; cart.js unchanged; no extra menu read.
- Table order with a sold-out line: 429 "Sold out: <item>. Remove it from your order, then confirm again." (Arabic too),
  item named as the guest's cart sent it; a sold-out choice is named in brackets. Cart kept; after removing, the order sends.
- Before: 409 "Prices or items changed", line removed with no name. Price changes and gone items still answer 409 as before.
- Checked in a browser EN and AR 390: 429, no menu read, remove, 202.
- Not covered: delivery and pickup (WhatsApp) send no expected total, so a page that has not read the change yet still
  sends the order, with the line flagged "sold out" for staff (old behaviour).

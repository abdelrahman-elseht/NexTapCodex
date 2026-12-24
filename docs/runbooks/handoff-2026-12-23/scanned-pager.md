# Pager for an order a waiter scanned (owner: yes, 2026-12-23). For ab0e71cd36381f1e9 when a slot is free. Tree S/try/got, new branch from S/work HEAD
Today: the guest's send fails (offline), a waiter scans the order code and staff confirm. The guest's page never hears of it: old cart, "Confirm", no pager,
no Ready, no "I got it", also after a reload.
Goal: the page keeps the unsent order when its code is shown, and once the network is back finds out whether the café has it. If yes: the cart empties and the
normal waiting or confirmed card, pager, Ready, ring, stamp and "I got it" follow, as if the phone had sent it. If not: the cart stays as it is, Confirm still sends the same
order id, never a second order.
Rules: ask only on moments the page already has (back online, back on the page, reload), few and bounded, never a timer that runs on; use the existing status
check or live connection; no new D1 write. Handle: code shown and never scanned, guest edits the cart after showing the code, guest cancels, staff cancel, scan after the guest
sent it, group order, code older than 3 hours, two unsent orders, the page closed. Raise no size limit (cart.js about 80 B free, order-ready.js about 125 B, sent-order.js about 86 B): stop
and report if it cannot fit. Cost per order and month in the same table style.
Also: the Received work is approved and merged, so take the word "trial" out of its code comments, docs and indexes, and state it as current.

# Waiter page, spec

Status: **shape chosen by the owner on 2026-12-24 (one order open, the rest one line each, with "To cashier" as the only button on the order). The page is built, not live; "Already with the cashier" is not built yet.** Tasks O-50 to O-58 in [TASKS.md](TASKS.md); element list in [inventory/waiter-and-pager.md](inventory/waiter-and-pager.md).

## What the page is for

A waiter opens it on their own phone, with no sign-in, scans a guest's order code and passes the order to the cashier. Today every order card carries three look-alike buttons and its full bill, eight orders fill almost four screens, and a wrong card cannot be removed.

## Shape chosen

- The café's name, logo and colours on a slim header, with Help. No title block or explanation.
- "Open" with its count. One order is open: table and name, age in minutes, items with their choices, the note, and one button, "To cashier".
- The other orders are one line each: table and name, items, age. Pressing one opens it and closes the first.
- "To cashier" opens over the page: table and total, the code for the cashier to scan, "Send on WhatsApp", "Done" and "Remove".
- Under the list, "Done · on this phone" with its count, closed until pressed.
- "Scan order code" stays at the bottom: the page's one main action.
- With no orders: a line saying to ask the guest for their order code.

Not chosen: a grid of table numbers, and every order open as a ticket.

## Nothing may be lost

Not drawn, and need their place in the build: the bill's lines (deals, service, tax, each item's price) behind the total, the "not on the menu" and "sold out" warnings on the order itself, "Reopen" in the Done list, "Change cashier number" (end of the list), the cashier number window, the status lines after a scan, the scan window with paste and photo, and the offline banner.

## How it was built

- `waiter.js` draws the list and the "To cashier" window; `waiter-page.ts` writes only the shell. The script also brings the new look to a page published before it.
- A new scan, or a code scanned again, becomes the open order. Done rows open the same window, with the code, the bill, "Reopen" and "Remove".
- The open order also shows the guest's phone number. A row says "Check this order" when an item is sold out or not on the menu.
- The status line after a scan sits above "Scan order code".
- "Remove" (O-52) takes the card off this phone only, and asks first, since there is no other copy.
- Fixed on the way: the code for the cashier was cut off on phones with a screen ratio above 1. Checked in a browser with a code reader, not with a real camera.
- Not checked: real phones, camera scans, iOS Safari, screen readers, the cashier's real scanner.

## Still open

- "Done" still changes this phone only (O-50). Whether the cashier and other waiters see it is an open decision in [TASKS.md](TASKS.md) and needs server work.
- O-51 (no alert for a new order) is not solved by this shape.

## Already with the cashier

The owner asked on 2026-12-24 for the cheapest way to tell the waiter that a scanned order had already arrived, using requests already made, with no refresh and nothing broken. The method below was picked for that ask by the coordinating session; the owner was told and can change it. Not built.

- When the guest's phone gets the server's 202 answer, the order code it draws carries a small "received" mark. No new request.
- After the scan the open order shows one small line: "Already with the cashier". Without the mark it says this is not known and to check with the cashier, never "not sent".
- A 202 with `unrung: true` ([orders that ring no phone](UNRUNG_ORDERS.md)) means no phone rang, so that code must not claim the cashier has it.

Build notes, from reading the code, not run: pass the mark to `SiteWaiterCode` as a separate argument, not in the order body the server checks; include it in the code's cache key (`site/group-cart.js`, `waiterCode`); keep the code under its 900-character cap; check the cart script's byte limit; test codes with and without the mark, from older saved pages, and in the cashier app's scan. Built with the waiter page.

Help lessons on the page change with it.

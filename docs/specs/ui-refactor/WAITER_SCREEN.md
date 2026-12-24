# Waiter page, spec

Status: **shape chosen by the owner on 2026-12-24 (one order open, the rest one line each, with "To cashier" as the only button on the order); not built.** Tasks O-50 to O-58 in [TASKS.md](TASKS.md); element list in [inventory/waiter-and-pager.md](inventory/waiter-and-pager.md).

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

## New, to check in the build

- "Remove" does not exist today (O-52). It takes the card off this phone only; ask before it, since there is no other copy.
- "Done" still changes this phone only (O-50). Whether the cashier and other waiters see it is an open decision in [TASKS.md](TASKS.md) and needs server work.
- O-51 (no alert for a new order) is not solved by this shape.
- Not decided: a small status line on the order, "Already with the cashier", when the scanned order had already arrived. Leave room for it; how to check is not chosen.

Help lessons on the page change with it.

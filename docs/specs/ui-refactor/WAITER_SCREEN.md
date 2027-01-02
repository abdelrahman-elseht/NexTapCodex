# Waiter page, spec

Status: **shape chosen by the owner on 2026-12-24 (one order open, the rest one line each, with "To cashier" as the only button on the order). The page is built, not live.** Tasks O-50 to O-58 in [TASKS.md](TASKS.md); element list in [inventory/waiter-and-pager.md](inventory/waiter-and-pager.md).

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
- Help lights the page's controls one at a time (2027-01-02, `waiter-help.js`), and each window has a help button: beside Close, or "?" beside ✕.
- "Remove" (O-52) takes the card off this phone only, and asks first, since there is no other copy.
- Fixed on the way: the code for the cashier was cut off on phones with a screen ratio above 1. Checked in a browser with a code reader, not with a real camera.
- The cashier's code on the template's own colours is a deep gold (#76551D to #8a6524), a separate commit on 2026-12-24 decided by the coordinating session. The library's pale gold on white read 0 of 24 modelled camera frames with the cashier app's reader worker, the deep gold 14 to 20. Cafés keep their own colours, which read 11 to 21 of 24. Fewer frames read as the order gets longer. A model of a camera, not a real one; Android's built-in reader was not tried.
- Not checked: real phones, camera scans, iOS Safari, screen readers, the cashier's real scanner.

## Giving a waiter the page (X-8, O-56)

Owner's pick, 2026-12-25: a link and QR beside the staff phones. Built, not live.

- Pager devices, Phones tab, under the connect button: a line "Waiter page". Opened: one sentence, the QR code, the link, "Send the link" (where the phone can) and "Copy link".
- Shown only where the waiter page exists: its static copy is written on publish for tier 2 and up, with a menu and table orders (`GET …/share?waiter`, `routes/owner-share.ts`). One file look, no new storage.
- Under "Done" on the waiter page: "Done only moves it in your own list. The cashier and other waiters are not told." (coordinator's choice, below).

## Still open

- A line carries at most 8 choices (`site/pager-request.js`, and the order route). A 9th was left off the order without a word. Since 2026-12-24 Confirm stops instead, with "Choose up to 8: <item>" (`site/cart.js`, no size raise, no request). The item window still lets the 9th be picked. Carrying more than 8 would change the order route, both staff apps, the push size and the code, and is not done.
- A choice over 60 letters ("Group: Choice") is cut. The order's priced lines (cashier, owner, staff, history) and the waiter page end it with "…". An order with no published prices, and a scan by an older app, still show it unmarked.
- "Done" changes this phone only (O-50). Coordinator's choice, 2026-12-25 (not picked by the owner; they can change it): it stays that way, because sharing it needs new requests from a page with no sign-in and server work, and the owner ruled out options that add cost. Built 2026-12-25 with the waiter link (X-8): the page says so under the Done button.
- O-51 (no alert for a new order) is not solved by this shape.

## Already with the cashier

The owner asked on 2026-12-24 for the cheapest way to tell the waiter that a scanned order had already arrived, using requests already made, with no refresh and nothing broken. The method below was picked for that ask by the coordinating session; the owner was told and can change it.

Built on 2026-12-24, not live:

- The order code carries `r: 1` when this phone's kept copy of the sent order says `unrung: false` (`site/group-cart.js`, `waiterCode`). `cart.js` keeps that only for a new 202 answer that rang a phone. No new request.
- Not marked: `unrung: true`, no answer, an "already received" answer, an order found later through `/status`, and a code from an older saved page. The mark is dropped rather than push a code over its 900-character cap.
- The open order shows "Already with the cashier.", or "Not known if the cashier has it. Check with them." It never says "not sent". A later code of the same order can add the mark, and none takes it away.
- The cashier app's scan ignores `r`.
- The owner approved the size limits on 2026-12-24: `group-cart.js` 8,850 to 8,910 bytes, and `cart.js` to 11,870.

Limit: a 202 means a staff phone rang, not always the cashier's. Below tier 4 one phone rings: the cashier's if one is set up, else the first connected.

Help lessons on the page change with it.

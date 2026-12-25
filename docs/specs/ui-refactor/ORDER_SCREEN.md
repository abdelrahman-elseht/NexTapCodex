# One-order screen, spec

Status: **style chosen by the owner on 2026-12-24 (style A, "like the cashier page", with the step bar of style B); built the same day, not live.** Code: `apps/owner/screens/order-page.tsx`. Tasks O-30 to O-34 and missing screen X-1 in [TASKS.md](TASKS.md).

## What the page is for

One order, on the owner's own phone. It opens from an order notification, or from order history. Today it opens as a card on top of the Pager devices settings, and it closes after Confirm when no stamp was given, taking Ready and Cancel with it. The cashier page is a different screen and stays as it is.

## Shape chosen

A page of its own, in the shape of the [cashier page](CASHIER.md):

- A back control, then a thin bar with three steps, New, Making and Ready, showing where the order is. It is not pressed; the main button moves the order on.
- The table or order type and name as the title, with how long ago the order came.
- Items with their options, then the note.
- Two quiet lines that open in place: the loyalty stamp, and the bill.
- One main button at the bottom: "Confirm order · total", then "Ready, tell the guest" once confirmed. The page stays open after Confirm. Once ready, the page says what reached the guest and the button closes it.
- Under it, as plain text: "Ignore" before Confirm, "Cancel order" (asks first) after. A small line under "Ignore" says what it is for: "For a fake order. Not counted in sales." The cashier's New card has the same line.
- Delivery and pickup: address, building, instructions, offers, and the guest's number with WhatsApp and Call, on the page itself. Warnings come above the items.

Not chosen: the bill and the loyalty number always open on the page, and a sheet over the screen the owner was on.

## Where everything went

The list of what the old card held is in [inventory/waiter-and-pager.md](inventory/waiter-and-pager.md).

| Old card | New place |
|---|---|
| A card on top of Pager devices | A page that covers the screen; the screen under it stays as it was and cannot be pressed |
| Close | "‹ Orders" at the top, and Close as the main button when nothing is left to do. From Pager devices (where a notification lands) it goes to order history, else back to where it was opened |
| Heading, Late badge, "Received at" | Title; how long ago, or "Late" in red, under it; "Received at" at the end of the page |
| Items, options, warnings on a line | The items. Prices per line and the totals are in the Bill line |
| Note, address, building, instructions, offers | On the page: the note behind a side bar, the rest as plain lines |
| Guest's number, WhatsApp, Call | On the page, under the address |
| Flagged and possible repeat | Above the items |
| Group cards, loyalty number, stamp result with Undo and WhatsApp, stamp retry, minimum-bill button, "no stamp", "already given" | Loyalty stamp line. It shows its value closed, and opens by itself for a group order, a stamp or a stamp problem |
| Confirm, "Show the stamp", Ignore (fake order) | Main button with the total; "Ignore" as text under it |
| "Confirm also adds this number's loyalty stamp" | Above the button, with the number masked |
| Ready, what reached the guest, "your order is ready" on WhatsApp, Received | Main button "Ready, tell the guest"; the answer under the title |
| Cancel order, its question and result | Text under the main button |
| Already confirmed (on another phone, or by name), guest or staff cancel, ignored | A grey line under the title |
| Not saved, try again | Above the main button |
| More than 24 hours old | A line says why Ready and Cancel are gone |

## Changes in behaviour

- The page stays open after Confirm, with or without a stamp. Before, it closed when there was no stamp, taking Ready and Cancel with it.
- Ignore closes the page, as before, unless another phone had already answered.
- For half a second after the main button changes, a press does nothing, so a double tap cannot confirm and then announce Ready.

## Open

- Whether Confirm and Ignore wait five seconds with Undo, as on the cashier page (proposed, not built).
- Wide screens: one narrow column in the middle for now.

## Known limits, older than this page

- The customer page sends at most 8 choices per item (`site/pager-request.js`).
- The server takes an order of up to 104 KB (`ORDER_BODY_MAX_BYTES` in `routes/pager.ts`; 8,192 bytes until 2026-12-24, which refused a long Arabic order). That is just above the biggest order the page can send: 40 lines, each with an 80 character name and 8 choices of 60, a full delivery form and a full group. A line's name and choices are counted in characters, as the page cuts them. An order that big gets no waiter code ("Too many items for one code").
- A notification holds about 4,000 bytes, so a very large order arrives without its last lines, with a count of them (`truncated`) that each screen says in its own language; no item's name carries it. The screens that show such an order in full read the rest once (`apps/owner/screens/whole-order.ts`); an order that arrived whole asks for nothing:
  - This page reads them from the order history.
  - The cashier's open order (New, Making, Ready) and the ring over one new order ask `GET …/counter/orders/:id/lines`. It answers a signed-in cashier, for one order of that phone's own page by its id, while the order waits or for 24 hours after it came: the lines only, never a list, a name, a number or an address. The staff Worker (which holds the order book) and the owner Worker are deployed together.
  - Without internet, when the read is refused or fails, or when the order is no longer on the server, a screen keeps what arrived and says how many lines are missing.
  - Rows, the owner's counter-mode ring and list, and the unanswered-order window show only what arrived, with the count.

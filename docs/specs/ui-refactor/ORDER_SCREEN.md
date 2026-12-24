# One-order screen, spec

Status: **style chosen by the owner on 2026-12-24 (style A, "like the cashier page"); not built.** Build it after the orders that ring no phone ([UNRUNG_ORDERS.md](UNRUNG_ORDERS.md)), because both touch the order screens. Tasks O-30 to O-34 and missing screen X-1 in [TASKS.md](TASKS.md).

## What the page is for

One order, on the owner's own phone. It opens from an order notification, or from order history. Today it opens as a card on top of the Pager devices settings, and it closes after Confirm when no stamp was given, taking Ready and Cancel with it. The cashier page is a different screen and stays as it is.

## Shape chosen

A page of its own, in the shape of the [cashier page](CASHIER.md):

- A back control, then the table or order type and name as the title, and how long ago the order came.
- Items with their options, then the note.
- Two quiet lines that open in place: the loyalty stamp, and the bill.
- One main button at the bottom: "Confirm order · total", then "Ready, tell the guest" once confirmed. The page stays open after Confirm.
- Under it, as plain text: "Ignore" before Confirm, "Cancel order" (asks first) after.
- Delivery and pickup: address, building, instructions, offers, and the guest's number with WhatsApp and Call, on the page itself. Warnings come above the items.

Not chosen: a page with New, Making and Ready steps on top, and a sheet over the screen the owner was on.

## Nothing may be lost

Everything on today's card keeps a place: see `apps/owner/screens/pager-order.tsx` and [inventory/waiter-and-pager.md](inventory/waiter-and-pager.md). These were not drawn and need their place in the build: the stamp result with Undo and the WhatsApp message, stamp retry and the minimum-bill button, group cards, "already confirmed on another phone", the cancel question and its result, "Not saved. Try again", a cancelled order, and orders older than 24 hours.

## Open

- Whether Confirm and Ignore wait five seconds with Undo, as on the cashier page (proposed).
- Wide screens.
- Fix with the build: after Confirm, the loyalty box still says to type the number before confirming (`order-card-parts.tsx`).

Help lessons and `data-help` anchors change with the page.

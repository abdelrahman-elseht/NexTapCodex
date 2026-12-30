# Order history page

Purpose: What the owner chose for Order history (O-60 to O-65): where the numbers come from, the shape of the page and what is kept.

Boundary: Built on 2026-12-24, not deployed. The page is `apps/owner/screens/order-history.tsx` with `apps/owner/order-history/`; the server side is `domain/order-records.ts`, `order-book-nightly.ts`, `order-history-store.ts`, `order-history.ts` and `routes/owner-order-history.ts`. Its second view, Sales, is in [SALES_SCREEN.md](SALES_SCREEN.md).

## Chosen on 2026-12-24

The owner first picked daily sales money with the list on each phone, then the same day picked "everything, full orders": every order with its items, options, name and number, on the server, so any of the owner's phones sees them. Full orders are kept 45 days. No customer or owner wording says that NexTap stores them, and no wording denies it.

## Page

- Today, 7 days, 30 days, 45 days (the days full orders are kept, so it is not read as everything since the start; its money covers those days). The chosen one is dark with white text. The Sales view keeps "All": daily totals stay, so its "All" is every saved day.
- The money large, one line under it (orders, cancelled, ignored, not confirmed, without a price), then "From confirmed orders, delivery fees included."
- One quiet line per order: where and who, items, amount and time. Every time and day on the page and in the download is the café's, whatever zone the phone is on, and a line above the list names it ("Times are Cairo time."). Cancelled and ignored ones are grey and say so.
- A pressed line opens in place: items with options, note, address, offers, total, WhatsApp Chat and Call, and "Open order" for 24 hours, then a line that says so. One at a time.
- One large button, "Download orders", for the chosen range; Share where the phone can share files.
- "Clear this phone's copy" at the end, in red, only on a phone that has orders of its own.
- Orders a phone kept that the history does not list (compared by order id, on the café's day, and only once that day is loaded) are listed after the others, under "Only on this phone". They are not in the money or the counts; when the café counted nothing in the range, one line says so in their place (never "EGP 0, 0 orders").
- A read that fails shows the phone's own list and "Try again".

The old note about losing orders (`keep-notice.tsx`) is removed on purpose.

## By plan (owner, 2026-12-30)

- Tier 1 has no live orders, so the page shows the tier 2 lock.
- Without Pro (tiers 2 and 3): Today and 7 days only, today included; this phone's own orders are cut the same, also with no connection. No download and no download reminder; one Pro note says what Pro adds. "Clear this phone's copy" stays.
- With Pro: everything above.
- The Worker cuts the answer (`keptDays: 7`, `locked: { pro: true }`), so nothing older reaches the phone. What is saved is the same on every plan, so older orders show the moment Pro is on.
- Signing out never says orders are only on this phone when the answer was cut: the café may still keep them.

## What counts as sales

Confirmed orders only (a stamp confirms too). The amount is what the customer pays: items with their paid extras, offers taken off, service, tax and delivery fee. Cancelled, ignored and unanswered orders are not counted. An order with no server price, or whose every line has no price (gone, sold out, a choice no longer on the menu), is counted as an order and said as "without a price", never as EGP 0. Lines the menu no longer offers are not counted as sold.

## How it is kept

- The order's record is one more column on its row in the page's order book (object schema version 7), written with the order: no extra request and no extra row.
- The nightly run packs each past local day's orders (gzip, roughly 30 to 70 bytes an order in tests with made-up orders) into `page_order_records` (migration `0058_order_history.sql`), and adds money, sold items and their hours to `page_order_days`. One batch, so a failed run writes nothing and is tried again an hour later. A day is rebuilt from its saved orders and the rows together, so a repeated or late run counts nothing twice. A saved day that cannot be read is left out of the list and named on the screen; its totals still show, the nightly run never writes over it, and the Worker logs the day and the kind of error, never its content.
- Today's orders are read from the order book when the page opens.
- Full orders are deleted after 45 days (`ORDER_RECORD_DAYS`, the one setting; the 03 UTC cron run, `scheduled-work.ts`). Daily totals, sold items and hours name nobody and stay, so best sellers and busy times can be shown for older days.
- A nightly database backup, kept 30 days, and D1 Time Travel can still hold a deleted order for up to 30 more days.
- Read only with `page:edit` on that page of that business. A cashier phone cannot read it. Nothing logs a name or a number.

## Deploy order

Apply migration 0058 first, then the staff Worker (it owns the order book), then the owner Worker with the owner app.

## Known limits

- A confirm made after midnight is lost from history only if the nightly run also fails for about two days.
- Orders taken before this is live have no saved items: they count, and only the phones that got them can list them.
- A day already counted before this is live has no money.

## Sales view

Built, not deployed: [SALES_SCREEN.md](SALES_SCREEN.md).

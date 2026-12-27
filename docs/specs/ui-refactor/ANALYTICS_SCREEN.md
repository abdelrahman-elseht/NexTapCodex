# Analytics: where the numbers live (A chosen 2026-12-25; built, not deployed)

Parent: [specs index](INDEX.md). Tasks: section 7 of [TASKS.md](TASKS.md) (N-1 to N-7; N-8 belongs to the NexTap staff app). What the Stats page holds today: [analytics inventory](inventory/analytics.md), screen A1 and A2. Pictures (drawings on the running app, made-up numbers) are in the project files, `design/analytics/numbers-{en,ar}.png`.

## Who and why

The owner opens numbers to see how the café is doing. Orders and money are on Sales ([SALES_SCREEN.md](SALES_SCREEN.md)) and Home ([HOME_SCREEN.md](HOME_SCREEN.md)). Stats still holds two things: what guests press or open on the page (only there), and a busiest hours card that repeats Sales but also counts cancelled and ignored orders.

## Rules for this slice

Saved numbers only. No new counting, no database change, no new request. Reuse the Sales parts (`order-history/sales-charts.tsx` `Line` and `Answer`, the part pattern `#sales/<part>`).

## Chosen: A, one place for numbers

The owner picked A on 2026-12-25. Sales gets one more line, "Page presses" / «الضغط على صفحتك», which opens as its own part (`#sales/<part>`). Stats stops being a separate page. Where Sales cannot be reached (a page that takes no orders, or a member with "See analytics" and no page editing), More keeps an entry that opens the same content. A member with page editing and no "See analytics" sees no line. A new café with no orders must still reach the line. (B, Stats kept as a small page of its own, was not picked.)

The content: "Last 30 days, up to yesterday"; the total presses on buttons; the four most pressed buttons and "Show all" (zeros included); the three most opened items, said to be opened and not sold, and "Show all"; when today's presses show. Below tier 3, the current "comes with tier 3" words.

## Removed with A

The busiest hours card. Sales "Busy times" covers it. Lost: the sentence "Yesterday, your busiest hour was …", and busy hours for a member who has "See analytics" but no page editing.

## Tasks

| Task | Today | In this slice |
|---|---|---|
| N-1 taps and card opens read as calls and sales | open | the words above |
| N-2 busiest hours count cancelled and ignored orders | Sales counts confirmed; Stats card counts all (`order-day-summary.ts`) | remove the card |
| N-3 "last N days" has no today | Sales has today; Stats does not | "up to yesterday" |
| N-4 today, comparison, days, download | done for orders and money; presses are 30 fixed days | nothing, except the extra below |
| N-5 chain main page shows no orders; no all-branches view | open | the empty card goes; an all-branches total needs a new read and is left out |
| N-6 "Menu item", Arabic zero, + button | + button gone on phones; the other two open | "Deleted item"; words for zero, not «٠» |
| N-7 different day clocks | Wi-Fi sign-ups dates are still UTC | filter them on the café's day (server filter only) |

## Extra, not approved (do not build): compare presses with the 30 days before

Same request and same one query over `page_tap_days` (primary key `page_id, day, …`), summing 60 days in two columns. Worst case taken: 500 businesses, each opening once a day, 100 items tapped every day: 15,000 opens × 3,000 extra rows = 45 million rows read a month, 0.2% of the 25 billion included on the Workers Paid plan (beyond it $0.001 a million; [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/)). Risk: it changes a report read that needs a test. Up is green, down is red, with a sign, as on Sales.

## With the build

The "Stats" tour (`tour.stats.*`), Help and `data-help` marks change in the same slice. Nothing from screen A1 is dropped other than the card above.

## As built (2026-12-25)

- `apps/owner/order-history/presses.tsx` is the content, used by Sales (`#sales/presses`, last row, also with no orders and when the orders cannot be read) and by `screens/analytics.tsx` on the old `…/analytics` address. That address moves to Sales for whoever can open it there; `destinations.ts` `pressesInSales` decides both that and the menu entry.
- Reads are the two Stats made (`…/tracking/report`, `…/tracking`), only when the part is opened; Sales reads no orders for it. The row on Sales has a fixed sentence, "What people press on your page.", not the drawing's "WhatsApp was pressed most", so opening Sales reads nothing more.
- "Last 30 days, up to yesterday": the app asks for 31 days ending today, and today is never added up.
- Words: a button that left the page is "Removed button"; an item no longer shown is "Deleted or hidden item" (the read cannot tell which); zero is "Not pressed" / «لم يُضغط»; under the total, "A press is not a call or a sale."; "most" is not said for a tie. "Counted through <date>" stays under the list. A failed read of the names now shows the error instead of unnamed rows.
- Dropped with the card: `screens/order-hours.tsx`. The server route `…/orders/hours` stays for apps not yet updated. The old "Numbers aren't connected yet" text could not be reached and is gone.
- Wi-Fi sign-ups: From and Through are days on the café's clock (`routes/owner.ts`), starting from the phone's own date; one day of difference either way is accepted. NexTap's staff pages still use UTC.


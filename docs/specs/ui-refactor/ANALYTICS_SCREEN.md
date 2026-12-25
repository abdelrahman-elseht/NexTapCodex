# Analytics: where the numbers live (proposed, not chosen, not built)

Parent: [specs index](INDEX.md). Tasks: section 7 of [TASKS.md](TASKS.md) (N-1 to N-7; N-8 belongs to the NexTap staff app). What the Stats page holds today: [analytics inventory](inventory/analytics.md), screen A1 and A2. Pictures (drawings on the running app, made-up numbers) are in the project files, `design/analytics/numbers-{en,ar}.png`.

## Who and why

The owner opens numbers to see how the café is doing. Orders and money are on Sales ([SALES_SCREEN.md](SALES_SCREEN.md)) and Home ([HOME_SCREEN.md](HOME_SCREEN.md)). Stats still holds two things: what guests press or open on the page (only there), and a busiest hours card that repeats Sales but also counts cancelled and ignored orders.

## Rules for this slice

Saved numbers only. No new counting, no database change, no new request. Reuse the Sales parts (`order-history/sales-charts.tsx` `Line` and `Answer`, the part pattern `#sales/<part>`).

## The two arrangements (owner to pick)

**A (recommended): one place for numbers.** Sales gets one more line, "Page presses" / «الضغط على صفحتك», which opens as its own part. Stats stops being a separate page. Where Sales cannot be reached (a page that takes no orders, or a member with "See analytics" and no page editing), More keeps an entry that opens the same content. A member with page editing and no "See analytics" sees no line. A new café with no orders must still reach the line.

**B: Stats stays, made small.** The same content as its own page under More, with a line that leads to Sales.

The content, both ways: "Last 30 days, up to yesterday"; the total presses on buttons; the four most pressed buttons and "Show all" (zeros included); the three most opened items, said to be opened and not sold, and "Show all"; when today's presses show. Below tier 3, the current "comes with tier 3" words.

## Removed, needs the owner's yes (both ways)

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

## Extra, not drawn: compare presses with the 30 days before

Same request and same one query over `page_tap_days` (primary key `page_id, day, …`), summing 60 days in two columns. Worst case taken: 500 businesses, each opening once a day, 100 items tapped every day: 15,000 opens × 3,000 extra rows = 45 million rows read a month, 0.2% of the 25 billion included on the Workers Paid plan (beyond it $0.001 a million; [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/)). Risk: it changes a report read that needs a test. Up is green, down is red, with a sign, as on Sales.

## With the build

The "Stats" tour (`tour.stats.*`), Help and `data-help` marks change in the same slice. Nothing from screen A1 is dropped other than the card above.

# Sales page: what the owner chose (2026-12-24, not built)

Parent: [specs index](INDEX.md). The second view of Order history ([HISTORY_SCREEN.md](HISTORY_SCREEN.md)), with a switch "Orders | Sales". Pictures with made-up numbers are in the project files, `design/history/charts-*.png` (`draw-charts.mjs`).

## Who and why

The owner opens it to see what sells and when. Today Order history gives money and a list of orders, and nothing about items or times.

## The page, top to bottom

1. Range: Today, 7 days, 30 days, All. Then days of the week, Saturday first: All, Sat to Fri. A chosen day limits every number and chart to that day inside the range, and lists each of those dates with its money.
2. Money, orders, average order, and the change from the period before.
3. Money by day (bars).
4. Busy times: a grid of days by hours, darker for more orders. Pressing a square shows its orders, money and what sold then.
5. Rows that each open their own part:
   - **Items:** sells most and least, by number or money; never sold (from the current menu); often bought together. One item opens its money, hours, chosen options with their extra money, and what is bought with it.
   - **Offers:** each order offer with times used, money of those orders and money off; each meal offer with number sold and money.
   - **Lost orders:** cancelled and not answered, count and money.
   - **How people order:** tables, delivery, pickup; busiest tables; usual time to confirm.
   - **Regular customers:** orders with a phone number grouped by it, 3 orders or more in the range, at most 45 days back. Delivery and pickup always have one; a table order has one when the guest left a WhatsApp number (loyalty on). A number staff type later at stamping is not on the order.

Times are written with AM and PM, ص and م (`apps/shared/clock.ts`). Both languages, RTL.

## What to do: proposed, waiting for the owner's OK (2026-12-24)

The owner found figures that lead to nothing (such as average order with and without a stamp card) worthless. Keep a part only when it answers "what will I do differently tomorrow, and what is it worth?". Pictures: `design/history/charts-4-what-to-do-{ar,en}.png` (`draw-useful.mjs`), made-up numbers. Each part is one amount, one sentence and one button, largest amount first.

| Part | Worked out from | Button | Shows from |
|---|---|---|---|
| Orders never confirmed (still waiting when the day ended) | day rows, plus their money (new field) | See these orders | the first day |
| Regulars who stopped (3 or more orders, then silent far longer than usual) | full orders with a phone number | Message them | 3 weeks |
| An item often ordered alone, and what is most often added to it (the amount assumes 1 in 10 adds it, and says so) | full orders | Make this offer | 100 orders |
| A weekday's quiet hours against the same hours on other days | day rows by hour | Make an offer for that day | 4 weeks |

Too little data shows when the part will be ready, never a guess. Words never say one thing causes another. `ignored` means staff marked the order fake: it is not an unanswered or lost order.

How "Message them" sends (one WhatsApp at a time by the owner, free, recommended; or WhatsApp's paid business service) is asked and not answered. Nothing sends by itself. Before any list goes live, every live page must be published again, because pages published earlier still show the old "only for this order" sentence.

## Data

The day rows (`page_order_days`, [order-records.ts](../../../workers/phase1-foundation/src/domain/order-records.ts) `DaySummary`) already hold orders and money by hour, items with number, money and hours, counts per order type and the usual confirm time. They stay after 45 days.

Not in the day rows yet, only in the full orders (45 days). Add these to the day summary **before the first deploy**, so no day is missing them and no new column or request is needed: lost money, offers, which lines are meal offers, money per order type, orders per table, chosen options per item, items bought together. Keep each list capped so a row stays far below D1's 2 MB.

## Not included

Profit (NexTap has no item cost). Price-drop offers on a single item are not marked on an order.

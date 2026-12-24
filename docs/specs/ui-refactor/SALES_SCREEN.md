# Sales page: what the owner chose (2026-12-24; built, not deployed)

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

## As built

- The screen is `apps/owner/screens/sales.tsx`, opened by the switch on Order history; the view and the open part are in the address (`#sales/items`), so Back closes them. It opens on 30 days.
- One read (`GET …/pager/sales`) brings 60 days of daily totals, the menu's item names and the first day with money; changing range, week day or part reads nothing. "All" reads once more (`?all=1`). Regular customers reads only when opened. Numbers are added up in `apps/owner/order-history/sales.ts`.
- Each part says its answer first in one plain sentence ("Thursday is your best day.", "Latte sells most."), then the numbers; the detail opens on a press. The owner's test (2026-12-24): a café owner understands it without being told.
- With a week day chosen (or Today), dates, hour bars and top items take the place of money by day and the week grid.
- The change is shown for 7 and 30 days only, when sales reach back that far; the earlier period's last day is counted up to the current hour.
- "Orders" counts confirmed orders. A cancelled, ignored or unanswered order is under Lost orders; one still waiting today is not lost yet.
- The grid's hours start after the longest quiet stretch, in two-hour rows. A square's day is the calendar day, so 1 AM after Thursday evening is Friday.
- Money by day shows weeks past 45 days and months past half a year.
- An item is followed by its menu id, so a rename keeps one row under the newest name. A meal offer is followed by its name.
- Regular customers is separate code (`sales-regulars.tsx`, `readRegulars` and its route) and can be removed alone.

## Data

The day rows (`page_order_days`, [order-day-summary.ts](../../../workers/phase1-foundation/src/domain/order-day-summary.ts)) hold all of it as keys in `sales_json` and `items_json`: no new column, migration or request, and no extra write for an order. Each order's record gained the item ids, a meal offer's items, what each option added and the offer ids (bytes on the order's own row). Lists are capped. Days counted before this is live show as orders only.

## Known limits

- Items bought together keep the 500 most common pairs of each day, so a rare item can list fewer partners.
- An item's money is its lines' price before order offers, service and tax. A café that changes currency would add the two currencies' item money together.
- A café with several branches sees one branch at a time, as in Order history.

## Not included

Profit (NexTap has no item cost). Price-drop offers on a single item are not marked on an order.

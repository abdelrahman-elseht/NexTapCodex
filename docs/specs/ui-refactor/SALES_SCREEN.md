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
- Better and worse (asked by the owner, 2026-12-25): the colour follows what it means for the café, not the direction, and a sign or arrow is always beside it (`order-history/change.tsx`). Green is good, red is bad, amber is "take a look", grey is about the same. Money within 2% is the same, down 3% to 9% is amber, down 10% or more is red.
  - Under the money: how much more or less, then why: more or fewer orders, and what each one paid (only when every order in both periods has a price; under 3% is "about the same").
  - Items: an arrow on a row only for a change of 20% and 3 sold or more. One item: its change in a coloured chip.
  - Lost orders: fewer than before is green. It compares whole days up to yesterday: the last 7 against the 7 before, or for 30 days the last 4 weeks against the 4 before (the read holds 60 days). Lost money shows red with a minus.
  - The average says "per priced order" when an order with no price is in the count.
- "Orders" counts confirmed orders, and the headline says "confirmed orders". With a week day chosen, the days counted and listed are those an order came in, so a day with none confirmed shows 0. On the Arabic page an item still on the menu has its Arabic name, a deleted one keeps the name it sold under; choices and order offers keep the words of the guest's order. A cancelled or unanswered order is under Lost orders; one still waiting today is not lost yet. An order staff ignored as fake is not lost money: it is only counted, in one line under Lost orders.
- The grid's hours start after the longest quiet stretch, in two-hour rows. A square's day is the calendar day, so 1 AM after Thursday evening is Friday.
- Money by day shows weeks past 45 days and months past half a year.
- Item money is the price of the items before offers, tax, service and delivery, so it does not add up to the total; the page says so where item money shows.
- An item is followed by its menu id, so a rename keeps one row under the newest name. A meal offer is followed by its name.
- Regular customers is separate code (`sales-regulars.tsx`, `readRegulars` and its route) and can be removed alone.

## By plan (owner, 2026-12-30)

- Tier 1: the tier 2 lock, with Page presses under it.
- Without Pro (tiers 2 and 3): the last 7 days' money and confirmed orders, money by day and the 3 items that sold most. Every other part is a locked row with "Pro" and no number. The Worker sends a smaller answer (`domain/plan-sales-view.ts`), so no hidden number reaches the phone, and `?all=1` gives no more.
- With Pro: everything here. What to do now needs Pro; its two lists of past guests need tier 3 too.
- Regular customers: tier 3. Without Pro always the last 45 days, with no choice of days; with Pro 45 days until the owner picks a range or a week day.

## What to do: chosen by the owner (2026-12-24, built, not deployed)

The owner found figures that lead to nothing (such as average order with and without a stamp card) worthless. Keep a part only when it answers "what will I do differently tomorrow, and what is it worth?". Pictures: `design/history/charts-4-what-to-do-{ar,en}.png` (`draw-useful.mjs`), made-up numbers. Each part is one amount, one sentence and one button, largest amount first.

It is a page under Sales, opened from a row at the top ("‹ Sales" goes back). It replaces the planned loyalty figures page (`charts-3-*`), which is not to be built. The rows already built on Sales stay as they are.

| Part | Worked out from | Button | Shows from |
|---|---|---|---|
| Orders never confirmed (still waiting when the day ended) | day rows, plus their money (new field) | See these orders | the first day |
| Regulars who stopped (3 or more orders, then silent far longer than usual) | full orders with a phone number | Message them | 3 weeks |
| An item often ordered alone, and what is most often added to it (the amount assumes 1 in 10 adds it, and says so) | full orders | Make this offer | 100 orders |
| A weekday's quiet hours against the same hours on other days | day rows by hour | Make an offer for that day | 4 weeks |

### Seven more, chosen by the owner (2026-12-25, built, not deployed)

Checked against the saved data in code (2026-12-25): all seven can be worked out with no database change, no new request and no extra write. Offer use needs the published offer list added to the read "What to do" already makes.

| Part | Worked out from | Button | Shows from |
|---|---|---|---|
| The busy hours of the coming day and what usually sells then ("Friday 8 to 10 PM you usually sell 35 lattes") | daily totals the app already has: orders per hour and each item's quantity per hour, same week day over 4 weeks | See what sells then | that week day has sales in 3 of the last 4 weeks |
| An item that sold clearly less in the last 30 days than the 30 before, and the money that is | daily totals the app already reads (60 days): each item by id, quantity and money | Open the item | 60 days of days that carry item ids |
| An hour when orders wait long to be confirmed and guests cancel | the full orders "What to do" already reads (30 days): order time, confirm time, who cancelled, price | Add a phone | 2 weeks |
| People with one order in the kept days and none for 14 days, and what those orders were worth | the full orders (45 days), by phone number | Message them (same list and "Don't message") | 3 weeks |
| The best selling item with a small price step ("EGP 3 more on latte is EGP 1,260 a month, if sales stay the same") | daily totals the app has: quantity in 30 days; the step is about 5% of its average price | Open the item | 30 days and 100 sold (the build's choice) |
| An offer that is on and barely used ("used 3 times in 30 days") | daily totals by offer id, and the published order offers (on, with `from` and `to`) | Change or stop it | the offer's `from` date, or its first use, is 14 days old |
| Menu items with no sale in 30 days | daily totals and the menu the Sales page reads (the "never sold" list already does this) | See them | 30 days of sales |

Limits to keep in the words:

- Falling item: only an item on the current menu that already sold in the earlier 30 days. Sold-out days are not saved, so never say why it fell. The money is the items' line price, before order offers, service and tax.
- People with one order: only what is kept is known, so say "one order in the last 45 days", not "never came back". Table orders count only when the guest left a number.
- Price step: an estimate, always with "if sales stay the same". Never say a higher price sells the same.
- Offer use: order offers only (meal offers are sold as items). A new offer with no start date and no use yet is left out, because its age is not saved.
- Unsold items: when an item was added is not saved, so a new one can be in the list. No button hides or deletes them in one press.
- Slow hour: a guest cancel keeps no cancel time in the saved order, so say how long confirmed orders of that hour waited and, beside it, how many guests cancelled; never that they cancelled because they waited. The amount is what those cancelled orders were worth. A café that presses Confirm late looks slow.

So there is no long scroll (chosen by the owner, 2026-12-25, from three drawings in `design/history/arrange/`): the biggest amount is open with its sentence and button, the next three are one line each (a short title, the amount and its period), and "N more" opens the rest as lines, closing the open one. Pressing a line opens it in place, one at a time. Parts with no amount come last: the barely used offer, unsold items, busy hours.

Too little data shows when the part will be ready, never a guess. Words never say one thing causes another. `ignored` means staff marked the order fake: it is not an unanswered or lost order.

"Message them" (chosen by the owner): a list of the people, each with a button that opens WhatsApp with the café's message ready; the owner presses send. Free, one person at a time, nothing sends by itself and no paid WhatsApp service is used. Each person can be skipped ("Don't message"), kept on that phone only: sharing the skip between owner phones needs a new table, which is not approved. A later, separate step (not to be built yet): [AUTO_MESSAGES.md](AUTO_MESSAGES.md). Before any list goes live, every live page must be published again, because pages published earlier still show the old "only for this order" sentence.

As built: `#sales/todo`, one file per suggestion in `apps/owner/order-history/advice/` (a new one is a new file listed in its `index.ts`). One extra read, only when the page is opened (`GET …/pager/sales/advice`, `domain/order-advice.ts`); nothing is written.

- Never confirmed: the 30 days before today; "See these orders" lists the newest 50. The two hours are named when they hold 3 orders and 40% of them.
- Stopped: 3 or more confirmed orders on 2 days or more with one phone number, silent for 14 days and three times their usual gap. The month's money is what they paid per 30 days they were ordering, never more than they paid.
- Ordered alone: the last 30 days, the item alone at least 10 times and the second item with it at least 3 times. Meal offers are left out.
- Quiet hours: 4 weeks of daily totals; only week days with sales in 3 of them; a two hour slot under 60% of the other days.
- "a month" is used when 30 days of sales exist; before that "so far".
- "Make an offer" opens the offer card in the page editor already filled in (`#offers=…`, `editors/offer-start.ts`): two items make a new bundle with both chosen and a title from their names, and the owner types the price; a quiet day and hours make a new checkout offer (under the charges) with the day and hours set, and the owner types the percent. An item no longer on the menu leaves the bundle empty and says which. Nothing is saved until Save offer (Done for a checkout offer), and guests see it only after Publish.
- Each suggestion has a tone: money being lost (red, minus), a chance to earn (green, plus), take a look (amber) or only to know (grey). The open one says the tone in words, then what was seen, then what to do about it. Under each amount, words say what the money is ("not confirmed, in 30 days"), not only the time.
- Every sentence says its amount and over what time. Money an offer could bring is never rounded up. On the Arabic page an item still on the menu has its Arabic name; a meal offer or a deleted item keeps the name the guest saw.

The seven more, as built (they differ from the table above where said):

- Busy hours: the coming day's busiest two hours over the same week day in the last 4 weeks; "See what sells then" lists the items.
- Selling less: the last 4 weeks against the 4 before (not 30 days), sold 10 or more before and 70% or less now; needs 8 weeks.
- Slow hours: in the last 30 days, two hours with 5 confirmed orders and 3 guest cancels, a usual wait of 5 minutes or more and half again the other hours'.
- Ordered once: one confirmed order in the kept days and no order for 14 days; the list shows the 100 who paid most.
- Price step: the best seller with 100 or more sold in 30 days, about 5% in whole money units.
- Barely used offer: a running checkout offer used 3 times or fewer in 30 days, 14 days old. "Change or stop it" opens that offer's card.
- Not selling: menu items with no sale in 30 days.

## Data

The day rows (`page_order_days`, [order-day-summary.ts](../../../workers/phase1-foundation/src/domain/order-day-summary.ts)) hold all of it as keys in `sales_json` and `items_json`: no new column, migration or request, and no extra write for an order. Each order's record gained the item ids, a meal offer's items, what each option added and the offer ids (bytes on the order's own row). Lists are capped. Days counted before this is live show as orders only.

## Known limits

- Items bought together keep the 500 most common pairs of each day, so a rare item can list fewer partners.
- An item's money is its lines' price before order offers, service and tax. A café that changes currency would add the two currencies' item money together.
- A café with several branches sees one branch at a time, as in Order history.

## Not included

Profit (NexTap has no item cost). Price-drop offers on a single item are not marked on an order.

## The offer card (built 2026-12-25)

The owner found the old offer form hard and long, and chose one card from drawings (`design/offer-form/5-one-card-*.png`): a new offer asks which items, then shows the card with its name, photo and sticker filled in, so typing the price is enough. Name and more (both languages, sticker words, tags, ready time, crossed-out price, ending the offer) sits behind "Edit". Code: `apps/owner/screens/live-editor/editors/offer-form.tsx` (see that folder's index).

- The card shows one photo, as the customer page does: the offer's own, else the first item's.
- The saved offer's shape is unchanged. A line for something not on the menu uses the offer's "Includes" list the customer page already reads (12 lines at most).
- A new offer can set its end date; left empty it ends after 7 days, as before.

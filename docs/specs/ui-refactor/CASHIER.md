# Cashier page, spec

Status: **style chosen by the owner on 2026-12-24 (style 1, "first order open"); built, not live.** O-11 and O-21 built 2026-12-25 (below). Done after it (2026-12-25): O-22, O-24 and the note in O-20. Element list and measurements: [inventory/cashier.md](inventory/cashier.md). Tasks: O-1 to O-24 in [TASKS.md](TASKS.md).

## What the page is for

Answer orders quickly, also when many come at once. Goal: one press per order (today 25 presses for 12 orders). Applies to the cashier phone (`apps/owner/screens/counter/cashier-app.tsx`). The owner's own phone in counter mode keeps its current ring and list in this slice.

## Shape

A bottom bar with three pages: **Orders**, **Stamps**, **More**. Stamps is absent when the plan has no loyalty (tier 3). Header: cashier's name, café and phone label, and the ring state.

### Orders
- Three tabs with counts: New, Making, Ready. The page opens on New, or on Making when nothing is new.
- **New:** oldest first. The first order is open: table or type and name, how long ago, items with options, and one main button "Confirm order · total" (no total when the order has no prices). A quiet line above it says when Confirm also adds a stamp. Below it "Details" and "Ignore", as plain text buttons. The other orders are rows with items; pressing one opens it and closes the first. Only one is open.
- After Confirm the next order opens in the same place, at once. A bar at the bottom says "Table 1 confirmed" with **Undo** for 5 seconds. The confirm is sent when the 5 seconds end, when another order is answered, or when the page is hidden or closed; Undo before that sends nothing and puts the order back. If sending fails, the order returns to New, says why, and offers Try again. Ignore works the same way.
- **Two phones, one order:** the first Confirm wins. Ignore never takes back a Confirm: the phone that pressed it is told "Already confirmed by …, so it was not ignored", with "Show" to open the order. A confirmed order is called off only with "Cancel order". Confirm still takes back an Ignore.
- **No reply to a send** (the server may or may not have it): "Connection lost. Checking this order." The phone asks at once, then up to 3 more times (after 5 s, 30 s and 2 minutes) while nothing answers, with one check for an order on its way at a time (the open card and these tries share it), because a reply can be lost without the phone ever going offline. It also asks when the connection comes back, when it is looked at again and when an order rings. It then shows what the server has; only an order still waiting says "Not saved". After the last try the line reads "Connection lost. Press Try again." Asking only reads: it never confirms or ignores (2026-12-27).
- **Answered elsewhere while this phone is open** (2026-12-30): an open screen that is told over its live connection (an order that rang there or rang no phone; [UNRUNG_ORDERS.md](UNRUNG_ORDERS.md) says how long each is kept) asks who, moves the order on and says "Table 1 · Already confirmed by …" (or "Ignored on another phone."). When that was the order open in New, the one that takes its place ignores Confirm and Ignore for a second, so a press already on its way answers nothing; after this phone's own answer it is as quick as before. A screen that is not told learns at Confirm, as before.
- **Cashier turned off while their phone is open:** the next thing pressed is refused, the phone goes to the sign-in and says why. Costs no extra read or request. A phone where nobody signed in may still answer (no screen offers it).
- **Making:** the one due first is open, with "Ready, tell the customer", then "Details" and "Cancel order" (asks first). Rows show items and time left; late ones say so.
- **Ready:** the order, how long it has been ready, whether the customer was told, WhatsApp when there is a number and they were not, "Picked up" to close it, and Cancel within its time limit.
- **Picked up by customer** (owner, 2026-12-30): once the customer taps "I got it", the order moves under its own heading below the waiting ones, with a green check and "Leaves by itself in 5 min" (whole minutes, then "less than a minute"). It leaves 5 minutes after the customer's tap, also when opened from its notification; order history keeps it. The tab's count is the waiting orders only. "Remove now" does what "Picked up" does. "Not picked up" returns it to the waiting orders for the normal Ready time: a mark on this phone only (other staff phones are not affected), and the customer is told nothing. An order open on screen stays in place while another waits below it, so it never moves from under a finger, and "Not picked up" ignores a press for a second after it appears. An open screen hears of the tap at once over its live connection; one that was not connected learns of it, with how long ago it was, as the app or an order is opened, never on a timer ([UNRUNG_ORDERS.md](UNRUNG_ORDERS.md)).
- "Scan order" stays at the top of New.
- A new order while one is open is added to the list and rings; it never replaces the open one or anything typed. A small line says a new order came.
- With the ring off, a new order joins New as soon as this phone has saved it, without a ring screen or sound (2026-12-26). The service worker says it saved one; only the phone's own store is read, so nothing more is asked of the server.
- Customer cancelled while it waited: the row says so and leaves when closed.
- Every warning and field of today's card stays: repeat, flagged, group order with its stepper, loyalty number, prices, offers, address, building, instructions, note, call and WhatsApp, already answered by someone else.
- Empty tabs say what will appear there.

### Ring
Picked by the owner on 2026-12-26; built the same day, **not live** (not yet tried on a real phone). Before it, one order had "Confirm order" and "Later", and two or more showed only "N new orders" with "See the orders". This screen confirms one order after another without leaving it. Pictures (project files): `design/red-screen/3-A-with-lines-*` (behaviour), `4-easier-to-read-*`, number 1 (look).

**Look.** The screen stays red with the count as its title. The open order is a solid white box with dark text, no faded or see-through text:
- A dark block with "Table" small and the number very large, the name beside it (delivery and pickup: the word in the block). The Late badge stays.
- The note first, on yellow, so a long order never hides it. Then each item with its quantity in its own column and its choices under it, worded as today ("Size: Large"). Item warnings, order warnings, the loyalty stamp lines, address, building, instructions and pickup time all stay. On a priced order each item shows its price at the other end of its line, quantity and add-ons included, the same amounts as the order's own page (owner, 2026-12-26); delivery, tax and service are only in the total on the button. An order without prices shows none. No bill.
- On an order whose customer gave a number, with loyalty on, a line under the name says how their card stood when they ordered (owner, 2026-12-26): "Free items taken: 2 · Stamps 3 of 8", "1 free item ready" when one is, or "New to stamps". New's open order shows the same line. It costs one indexed database row read per such order (D1: 25 billion a month included, then $0.001 per million) and no new request.
- Offers and discounts are written (owner, 2026-12-26): the order's offers on green under the note, above the items, each with the amount it takes off; an item sold at an offer price (its own discount, or a meal offer) says "Offer price" under its name. A loyalty free item is not part of an order (the customer shows a code, given in Stamps): when a Confirm's stamp finds one ready, the top of the red screen says so ("Table 4 · Stamped: 0 of 8 · free item ready"); after the last order the Orders page says it.
- The other waiting orders are one line each in a white box under it, oldest first: table (bold), name, number of items. Three lines, then "+N more orders", which shows them all.
- "Confirm Table 4" with the total under it, dark with white text; the word follows the order ("Confirm delivery", "Confirm pickup"). Under it "Later", a white outline.
- A long order scrolls inside its box and says how many items are below. The lines and buttons stay in sight.

**Behaviour.**
- The oldest order is open. Pressing a line opens that order in the box and the previous one goes back to its line, as in New.
- After Confirm the next order opens by itself. A dark bar under the title says "Table 4 confirmed" with Undo (5 seconds, the last answer only, as in New). After the last one, the Orders page with the usual Undo bar. A send that fails goes back to New with its reason.
- Each time the open order changes, Confirm is dimmed for 1 second, so a double press never confirms the next one.
- A new order only adds a line and raises the count. The open order and the buttons do not move.
- The sound stops at the first press on Confirm or a line. It rings again if orders still wait and nothing is pressed for 20 seconds. "Later" leaves all of them in New and stops the sound.
- A group order is confirmed here too (owner, 2026-12-27): the stamp line says how many friends with a number are stamped with it ("Also adds 1 stamp to 010•••678 and 2 friends"), and "Change" beside it opens the order in New, where the number can be lowered. It shows "Open order" as before when the guest who ordered gave no number (staff type it in New) or the cashier's plan has no stamps.
- An order that needs a person first (flagged, repeat), or no signed-in cashier: the main button is "Open order" instead of Confirm. The other lines can still be pressed.
- A test ring or an order without its number: "Stop ringing", as today. With others waiting it drops that one and the next opens.
- Confirm on the last one, "Later" and "Open order" close the screen; taps are ignored for a moment after, so a double press does not reach what was underneath.
- A send that fails comes back as a waiting line with its reason. What another phone already answered is said at the top.
- The customer cancels while it rings (O-7): once this phone has the cancel (over its live connection or by its notification), the order stays on the screen and "The customer cancelled this order" takes the place of Confirm, with one button, "Next order" ("Close" when it is the only one). A waiting line says "Cancelled". If the phone was not told yet, the server refuses the press and the same words are said (at the top of the red screen, or on Orders after the last one). Reopening the app does not bring back the red screen for it.
- "Open order" also shows for an order with a loyalty number typed in New but not sent, and for one the server says can no longer be answered.
- No new request or server change: an order too big for its notification is read when it is open, as New does.

The owner's own phone keeps its ring ("Open order"). The tap that lets the phone play sound stays, with its reason.

Words (O-12, O-13, built 2026-12-26, not live). Every ring button says what it does:

- The tap screen keeps taking a tap anywhere, and draws "Turn on ring" as a button.
- A test ring, or an order that arrived without its number: "Stop ringing", on the cashier's ring and the owner's. In New the same order says "Remove from list".
- The owner's ring over one order says "Open order". In the owner's waiting list, an order with no page to open says "Remove from list".
- More, Alerts and ring: one line says what each of the two buttons is for, the alerts first. On Orders only one of the two lines shows at a time.

### Stamps
Number, minimum-bill box, "Add stamp"; then Find card, Scan free-item code, How stamps work. Everything after a card is found stays as it is. A known customer with no name reads "Customer •••456", not "New guest".

### More
Stop orders (with its state), Sold out today (below), Alerts and ring, Language, Help, Change cashier (sign out), Leave cashier mode (manager PIN). Blocked alerts say how to allow them. While alerts are off, a line on Orders says new orders will not ring and may not show here, with one button, and an empty New says to turn alerts on (2026-12-26).

## Camera will not open (O-11)

Owner's pick, 2026-12-25: a photo and the explanation, both. **Assume the cashier knows nothing about phones**, here and on every cashier screen.

- A red line, then one main button, "Take a photo of the code": the phone's own camera takes one picture and the code is read from it, for an order code and a free-item code. No server change. A typed code is not offered: an order's code holds the whole order.
- When the camera was refused: under it, numbered steps for this phone (iPhone or Android, browser or installed app, which browser), each with a small picture of what to press, then "Try again" (`apps/owner/screens/counter/camera-help.tsx`). When it failed for another reason: close other apps that use the camera, then Try again.
- The way on by hand and Cancel stay at the bottom.
- Menu names come from public guides, not yet checked on real phones. The photo is not yet tried on a real phone.

## Sold out today (O-21)

Owner's pick, 2026-12-25: **any signed-in cashier** (not managers only). Built, not live.

- More, "Sold out today", with how many items are sold out. Its own page: Back, one line of help, a search, the menu by category.
- One button with words per item: "Sold out" (نفد). A sold-out item says "Sold out until 4 AM" in red and offers a dark "Sell again" (إعادة البيع). After a change, a line with Undo.
- The list is what customers see now (the live page), not the unpublished draft. A change republishes the live page, as the owner's switch does, and comes back by itself at 4 AM.
- The server takes a cashier's change only for an item on that list: one the owner has hidden is refused.
- Sold out while it is already in a customer's cart: the line stays out of the total, Confirm is dimmed, and a tap says "Sold out: <item>" and sends nothing until the line is removed. A page that has not read the change yet is refused by the server with the same words and keeps the cart.
- Not saved, or saved but not shown to customers yet: said on the item's own row. Never silent.
- No new storage. Who marked it is not recorded (the owner's switch records none either).

## Rules
- Tokens and existing components only; buttons at least 44 px; nothing covers a button. White space and thin lines, no cards inside cards.
- Movement: short, in place, off when the person asked for less motion. Rows leave and arrive smoothly; the button answers in its own place.
- English and Arabic equal, right to left included; «العميل», formal Arabic, "customer" in English on this page.
- Wide screens: list on one side, the open order on the other.
- No server change in the first slice (Sold out today, added later, has its own routes). The window for orders that rang no phone (F-4) was a later slice, approved and built after it: [UNRUNG_ORDERS.md](UNRUNG_ORDERS.md).
- Help topics, lessons and `data-help` anchors change with the page.

## Where everything went

| Today | New place |
|---|---|
| Alerts bar | Line on Orders while off; More, Alerts and ring |
| Turn on ring, language | More; ring state in the header |
| Scan a guest's order | Orders, New |
| Orders now, Stop orders | More, Stop orders (state on the row; a line on Orders while something is stopped) |
| Not confirmed pill and sheet, waiting sheet (See all, Bigger, Hide) | New tab |
| Order card | The open order |
| Being made list | Making and Ready tabs |
| Close on a ready row | "Picked up" |
| Stamp form, Find card, free-item code, How stamps work | Stamps |
| Sign out, Help, Leave cashier mode | More |

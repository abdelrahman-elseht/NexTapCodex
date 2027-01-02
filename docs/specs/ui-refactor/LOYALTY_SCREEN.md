# Loyalty stamps page (partly approved and partly built)

Parent: [specs index](INDEX.md). Tasks L-1 to L-7 in [TASKS.md](TASKS.md) section 6; element list in [inventory/loyaltyteam.md](inventory/loyaltyteam.md), screens L1 to L5. Pictures with made-up content are in the project files, `design/loyalty/` (`draw-loyalty.mjs`).

## Where the design stands (2026-12-25)

| Part | State |
|---|---|
| Three tabs: Customers, Stamp card, Staff (الموظفين; was "Cashiers") | Approved, renamed 2026-12-25; built, not live |
| Customer found: one press saves, with Undo | Approved; built, not live |
| Move a card to a new number, owner app only | Approved (rules below are for the build); built, not live |
| Stamp card tab, "What is free?", a rule opened (`6-card-{en,ar}.png`) | Approved (2026-12-25); built, not live |
| Staff tab: add, rename, turn off, new PIN, locked cashier (L-2, L-3); cashier phones | Approved (2026-12-25); built, not live |
| Customers tab: last 14 days with zero days, stamps to check (L-7) | Picked (2026-12-25): a "By staff / By day" switch; built, not live |
| First visit and stamps off, with the tabs | Approved (2026-12-25); built, not live |
| "What is free?": the free item picked from the menu (option 1) | Picked (2026-12-25); built, not live |

Pictures and scripts are outside the repo, in the project files `design/loyalty/` (`parts.mjs` holds the shared look).

## Stamp card tab (approved by the owner, 2026-12-25)

- Switch at the top saves at once, shows "N customers have a card", Undo (L-5). Then the card as customers see it, with "Change". Then "Rules", closed lines showing their value: time between two stamps, smallest order, words under the phone box, friends ordering together, cashier limits (stamps a day, minutes to undo). Each line opens its own small page with the same choices as today (the words line keeps From my program / My own text / No line, both languages).
- "What is free?": stamps needed (2 to 20), the free item (below), the card updates as you change; says what happens to cards already stamped (fewer or more needed).
- Every change saves by itself (same `PUT /loyalty/settings`), "Saved" with Undo; "Your page changes when you publish" (with a way to Your page) only when the page's line or group choice changes.
- L-6: a wrong value turns its own box red with the reason (smallest order: up to 1,000,000) and is not saved.

## Staff tab (approved by the owner, 2026-12-25)

Pictures `cashiers-{options,cases}-{en,ar}.png` (`draw-cashiers.mjs`), option 1.

- One line per person with their job (and tables for a waiter); a name opens its own small page. Turned-off people under one closed line. "Add a cashier" is the main button, then "Cashier phones".
- A person's page: name, job (Cashier or Manager), tables (only where the page takes table orders), "Give a new PIN", "Turn off". Name, job and tables save by themselves with "Saved" and Undo.
- A locked cashier shows above the tabs, on every tab, with the time the lock ends (cafe time) and "Give a new PIN".
- Turning off the only manager asks first. "Turn off" beside a cashier phone asks first too (2026-12-26, O-37), in the same window: it names the phone, says it stops getting order alerts and that a signed-in account on it can use the whole app; "Keep on" leaves it. With no manager, "Make this phone a cashier phone" says "Add a manager first".

## First visit and stamps off (approved by the owner, 2026-12-25)

Pictures `first-visit-{en,ar}.png` (option 1) and `stamps-off-{en,ar}.png` (`draw-first.mjs`).

- The three tabs show from the start. With stamps never on and no cards, the page opens on Stamp card: one heading and sentence, the empty card with "Change", and "Turn stamps on".
- After turning on: the normal Stamp card tab, "No customer has a card yet", and while there is no staff a line "Add staff to stamp at the counter" that opens the Staff tab.
- Turning stamps off saves at once, says how many customers keep their stamps, with Undo.
- Customers tab while off: says stamps are off and that the stamps are kept, "Turn stamps on", and a line to delete a customer's card (number box, asks first).
- "Turn stamps on" opens the free item list first when no free item was ever chosen.

## "What is free?" (picked by the owner, 2026-12-25)

Pictures `free-item{,-more}-{en,ar}.png` (`draw-reward.mjs`), option 1.

- "What is free?" stays short: the card, stamps needed, the free item as one line, the words under the phone box.
- The line opens "Pick the free item": "On my menu" (search, categories in the Products order, "Any from <category>") or "Only for stamps" (name in English and Arabic). A pick saves at once, with Undo.
- Picking copies the item's name into the program's words; no database change.
- Not built: "<item> is not on your menu now". The program keeps only words, so it cannot tell a removed item from words written only for stamps; it needs the picked item's id stored (a database change to ask the owner about).

## The gift a customer can use in their order (owner's go-ahead 2026-12-28, trial branch)

- "What is free?" reads "What is the gift?", and its picker "Pick the gift", with three tabs: **Free item** (the menu, as before), **A discount** and **Only for stamps**.
- **A discount** is one of five: money off the order, free delivery, buy some get some free, percent off an item, items together at one price. The boxes are the checkout offers' own; days, hours and dates are left out, because a promised gift must not end. "The most it takes off" is optional. The name customers read is made from the choices in both languages.
- A free item or a discount works in the customer's own order and at the counter. Words "Only for stamps" are given at the counter only.
- A free item picked before this gets one line, "Let customers use it in their order": nothing changes for a business that does not press it.
- "Works together with your offers" is on; off, the page's offers step aside for an order with the gift.
- A change is for gifts earned from now on. A gift already earned stays what it was.
- Staff: an order with a gift shows it first among its offers. When the gift was used elsewhere before Confirm they read what to charge. At the counter a gift that a waiting order holds has no Give button and says which order.

## The last 14 days (picked by the owner, 2026-12-25)

The owner said the figures per staff member matter, must show without scrolling and must be tidier. Of two pictures (`last-14-days-staff-{en,ar}.png`) they picked **B, a switch**. Not chosen: A, the staff table with the days under it on one long page.

- Under Find: "Check these stamps" when there is something to check (the newest one; "Show N more" opens the rest), then "Last 14 days".
- A switch: **By staff** (first) and **By day**. Columns: stamps, free items, undone.
- By staff: a line each, then "All". Stamps given in the owner's app show as "Owner app".
- By day: Today, Yesterday, then dates, all 14 days; a day with no stamps shows 0, greyed.
- Under it: how many customers have a card (all of them, not only these 14 days).
- With no stamps at all: "No stamps yet.", no switch. With stamps off it shows only if there is something to show.
- No new request and no database change: `/loyalty/summary?days=14` as before.

## Who and why

The owner (or a manager) sets the card up once, adds a cashier now and then, and comes back when a customer says their stamps are wrong. Today it is one page of about four phone screens: rules, cashiers, cashier mode, 14 days, remove and fix, with finding a customer at the very bottom.

## First screen: three tabs (picked by the owner, 2026-12-25)

**Customers, Stamp card, Staff**, like the connected phones page. The owner renamed the third tab from "Cashiers" to "Staff" (الموظفين) on 2026-12-25, because it lists managers and waiters too; "Add a cashier" and "Cashier phones" keep their words. Chosen over one short page with closed lines.

- Customers: "Is a customer asking about their stamps?", the number and Find; under it the last 14 days with a line per day, days with no stamps as 0, and "customers have a card" apart from the 14 days (L-7).
- Stamp card: the on/off switch, the card as customers see it, then the rules. Turning stamps off saves at once and says how many customers have a card, with Undo (L-5).
- Staff: each person, turned-off people under one line, "Add a cashier", cashier phones.
- A locked cashier shows above the tabs, on every tab, with the time the lock ends and "Give a new PIN" (L-3), so a tab cannot hide it.
- First visit: the empty card, one sentence and "Turn stamps on". Approved 2026-12-25 with the tabs there from the start.

The page keeps reading `/loyalty/settings` and `/loyalty/summary?days=14`: no new request, no database change.

## The customer found

The card as the customer has it, the last stamp with who gave it, and the last free item.

1. **Chosen (2026-12-25, their "تمام ماشي" read as yes): one press saves, with Undo.** "Add a stamp", "Remove one", "Give a free item". Each press is one `fix-count`; Undo sends the old number.
2. Not chosen: **change, then Save.** A minus and plus, then "Save: 6 stamps". Close to today.

- The buttons name the program's own free item; the pictures use a coffee.
- "Give a free item" adds one card's worth of stamps; while one is waiting the button takes it back.
- Undo after "Remove one" brings the number back, but the oldest stamp date may stay lost.
- "Delete this card" asks first and cannot be undone. Owner only; a team member with the loyalty permission can fix stamps.
- With stamps off the server refuses to show a card (`loyalty_off`), so Find can only delete one.
- Extra, optional: "Send the card on WhatsApp" uses the message and `card-link` route the order card already has: one request when pressed, nothing written.

## What the server allows today

| Wish | Today | How |
|---|---|---|
| Rename a cashier | Yes, tried on a local copy | `PATCH /loyalty/cashiers/:id` with `name` |
| Remove a cashier | No route | "Turn off"; turned-off people go under one closed line |
| Unlock a cashier | Yes, read in code | A new PIN clears the lock |
| Give or take back a free item | Yes, tried on a local copy | `POST /loyalty/fix-count`, plus or minus one card's worth of stamps (0 to ten cards) |
| Move a card to a new number | No route | `fix-count` answers 404 for a number with no card. See "Moving a card" |

## Moving a card to a new number (screen approved 2026-12-25; owner app only)

The owner wants the stamps to follow a customer who changed number, the old card gone, and a person checking the card is theirs.

- Check: by eye, no box to paste a link in. The screen warns "Check it is really them" (show the café's WhatsApp message with the card, or ask name and last visit) and needs a tick. No code can reach a number they no longer have, and no SMS service is added.
- Who: only the owner app (owner only), never the cashier phone (a cashier-mode phone already gets `counter_locked` for every other route). A manager's PIN leaves cashier mode, as today.
- Opened from a new line under the customer's card, "Move to a new number". Pictures `5-move-{en,ar}.png` (`draw-move.mjs`).
- Cost estimate (not measured): 1 request and a few D1 rows written per move (a move onto an existing card also re-points that card's history rows). Even 500 businesses x 10 moves x 30 rows a month is 150,000 rows against 50 million included: $0 extra.
- By hand today, with no new work: the cashier stamps the new number once, the owner adds the rest and deletes the old card. The history is lost.

### Rules so no stamp is lost or doubled (for the build; from reading the code, not run)

One new owner-only route, no database change, one D1 batch (all or nothing), every write conditional on what the screen showed (card still under the old number, same stamps, same free items used), and an audit record.

| Case | Rule |
|---|---|
| New number has no card | Change the card's `phone_key` and last 3 digits. The row and its id stay, so history, free items and an order's one-time free-item code still work. The old card link and its free-item page stop, because they hold the old key; "Send the card to the new number" gives the new link. |
| New number already has a card | Show that card's name and count and the total, then "Add them together". No Undo. Keep the new number's card: add the old stamps (first converted to today's stamps needed, as a stamp does) and free items used, re-point history, delete the old card. |
| Pressed twice, or two phones | The second write matches nothing under the old number. If this card is already at that number, answer done; else "This card already moved". Nothing is added twice. The button is busy after one press. |
| Undo after the card was used | Undo works only while stamps, free items used and last stamp are as the move left them. Otherwise "Used since the move" and nothing changes; the owner fixes it by moving again or changing the count. |
| A free item waiting | It is part of the stamp count, so it moves (or adds) with it. |
| Wrong new number typed | A valid mobile, not the old one. The tick line reads the whole number back. A card already there shows its name before anything is added. Undo right after. |
| An order still waiting under the old number (up to 24 hours) | Stamping it starts a new card under the old number. Move again to add it. |

Stamps off: a card cannot be shown, so it cannot be moved (same as fixing the count).

## Nothing may be lost

| Today | New home |
|---|---|
| Stamps on, and the program's rules | Stamp card tab |
| Cashiers, PINs, roles, tables, add | Staff tab |
| Cashier mode on this phone, other phones | Staff tab |
| Last 14 days, per cashier, stamps to check | Customers tab, under Find; stamps to check show there |
| Fix a customer's stamps, remove a customer | Customers tab, behind Find |
| "How to do this", "Show me this page" | "?" (the tour, which leads to the written steps) |
| Plan below tier 4: cashier part only, "Choose what to keep" | Only the cashier part; the card stays on top. Not drawn yet |
| Plan lock for tiers 1 and 2 | Unchanged. Not drawn |
| "Your page changes when you publish" | With the Saved message |

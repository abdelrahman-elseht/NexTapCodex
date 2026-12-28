# UI refactor: the full task list

Status: **reading finished; section 0 fixed on 2026-12-24 (F-4 last); cashier page, one-order screen, waiter page, connected phones, order history, Products list, Home, menu styles and the page editor's screens chosen (see [CASHIER.md](CASHIER.md), [ORDER_SCREEN.md](ORDER_SCREEN.md), [WAITER_SCREEN.md](WAITER_SCREEN.md), [PHONES_SCREEN.md](PHONES_SCREEN.md), [HISTORY_SCREEN.md](HISTORY_SCREEN.md), [PRODUCTS_SCREEN.md](PRODUCTS_SCREEN.md), [HOME_SCREEN.md](HOME_SCREEN.md), [MENUS.md](MENUS.md) and [PAGE_EDITOR_SCREEN.md](PAGE_EDITOR_SCREEN.md)), no other design approved.** The owner chooses each design from pictures first.

Read on: staging of 2026-12-24 (merge `985be2c2`), locally, at 390 px, and where noted 320 px and 1280 px, in English and Arabic.

Map: [Rules](#rules-for-every-page) · [0 Fix first](#0-fix-first) · [1 Shared parts](#1-shared-parts) · [2 Orders](#2-orders-cashier-order-card-waiter-pager-history) · [3 Products](#3-products-photos-planned-changes) · [4 Page editor](#4-page-editor) · [5 Home and menus](#5-home-menus-share-wi-fi-plan) · [6 Loyalty, team, sign-in, help](#6-loyalty-team-sign-in-help) · [7 Numbers](#7-numbers-analytics) · [8 Staff app](#8-nextap-staff-app) · [Missing screens](#missing-screens) · [Misleading](#misleading-screens-and-words) · [Lessons](#lessons-that-change-with-each-slice) · [Order of work](#order-of-work) · [Decisions](#decisions-for-the-owner) · [Not checked](#not-checked)

**Level:** 1 = can lose money, orders or trust, or stops the work. 2 = slows or confuses people often. 3 = polish.
**Proof:** B = seen in the browser. C = read in code only.
Reference codes (C10-a, E-F1 …) point to the area's file in [inventory/](inventory/), which also lists **every element and state** of each screen. That list is the "nothing may be lost" check for each redesign.

## Rules for every page

From the owner:

1. A person knows what the page is for without being told or taught.
2. One main action. No other button competes with it.
3. Not many things at once. Essentials first, the rest one step away.
4. Order pages stay easy with very many orders.
5. Every press answers in its own place with a small movement, so people feel it (Save is the main example).
6. English and Arabic are equal, right to left included. Arabic word for customers: «العميل / العملاء».
7. Nothing the product does today is lost. Each slice starts from the element list in `inventory/`.
8. Help lessons and pictures change in the same slice as the page.
9. The public customer page's animations are never dropped or re-timed.

## 0 Fix first

Small, separate from any design. All done on 2026-12-24; F-4 last, after the cashier page (below). The table keeps the fault as it was found.

| ID | Task | Level | Proof | Ref | State |
|---|---|---|---|---|---|
| F-1 | Arabic digits (١٤) are deleted in tax, service, delivery fee, offer minimum and service price (offer discount: same code). Done then removes the charges, and an offer applies to every order. `decimalText` in `apps/owner/number-text.ts` converts them, but needs F-19 first | 1 | B | E-F29 to E-F31 | Done |
| F-19 | A price typed with a comma is 100 times too high: "12,50" becomes 1250, because `decimalText` drops the comma. "2.5" minutes becomes 25 | 1 | B | products R8 | Done |
| F-2 | Tax 140 shows an error, but Done closes and stores 14, the last valid number typed on the way | 1 | B | E-F11 | Done |
| F-3 | Done closes the editor window before the save answers; a failure shows only at the top | 1 | B | E-F1 | Done |
| F-4 | No staff phone connected: the customer reads "Not sent. Show this to your waiter", the owner is told nothing and nothing is kept | 1 | B | ownerhome §9 | Done, not live ([spec](UNRUNG_ORDERS.md)) |
| F-5 | An order card opened from its notification still offers Confirm and Ignore after another phone answered or the customer cancelled | 1 | B | P-F25 | Done |
| F-6 | Orders cancelled by staff are stored as "confirmed" in the daily totals. Fix before any screen shows that number | 1 | C | analytics S1 | Done |
| F-7 | NexTap staff Analytics reads a table nothing writes, so it always shows zero | 1 | B, C | A3-F1 | Done |
| F-8 | Leaving Products with an unsaved price drops it with no question | 1 | B | products P09b | Done |
| F-9 | The customer-cancelled notification opens Home, not the order | 2 | C | P-F20 | Done |
| F-10 | Waiter page: the typed code is wiped when the camera is refused | 2 | B | W-F3 | Done |
| F-11 | A file that is not a photo opens the crop window with Confirm stuck | 2 | B | products P06 | Done |
| F-12 | Tables are locked to tier 4 on screen; the server allows tier 3. Decide which is right | 2 | C | P-F4 | Done |
| F-13 | Turning loyalty off says "Saved. Stamping uses it now." | 2 | B | loyaltyteam L1 | Done |
| F-14 | Setting up a cashier phone with no manager says "Sign in as the owner first" to a signed-in owner | 2 | B | C24-a | Done |
| F-15 | Staff app shows raw codes (`internal_error`, `publication_failed`, `forbidden`) | 2 | B | S10, S11, S30 | Done |
| F-16 | No general "something went wrong" screen outside the page editor: a page file that fails to load can leave a blank page. Check on the built app first | 2 | C | ownerhome corrections | Done |
| F-17 | Zero tax cannot be typed and the message does not say to leave it empty | 3 | C | E-F12 | Done |
| F-18 | Plurals: "1 orders", "1 kinds of access"; Setup card says «للزباين» | 3 | B | Help spec list | Done |
| F-20 | Valid percents such as 1.1 or 0.57 were refused by the server and the staff app (1,146 of the 10,000 two-decimal values) | 1 | C | found while fixing F-1 | Done |
| F-21 | Charges window: one wrong number made the example show 100 for every order type, as if there were no charges, in both languages | 2 | B | found by the owner | Done |

F-12, owner's decision of 2026-12-24: the **number of tables** opens at tier 3, because tier 3 has the pager. Splitting tables between waiters or phones stays tier 4, since tier 3 has one phone and one cashier.

F-6: days already written cannot be corrected (order rows are kept 2 days). An order cancelled by staff after that day's nightly run still counts as confirmed.

F-4, what is known: the server has the whole order, writes it, finds no phone, deletes it and answers `staff_unavailable`; nothing is logged. It could keep the order for the 2 days other orders are kept, without a database change.

F-4, owner's choice (2026-12-24): keep the order. A window tells the cashier first; the owner gets it when nobody answered within 3 minutes or no cashier phone is set up. One window for any number of orders, and it waits while the cashier is in the middle of something. The customer reads that the order was sent and is asked to tell the waiter too.
Approved 2026-12-24: the server may hold such an order's content until a phone picks it up, 24 hours at most, and the open screens hear of it over a sleeping live connection, with no repeated checks. Spec: [UNRUNG_ORDERS.md](UNRUNG_ORDERS.md); built after the cashier page.

## 1 Shared parts

Built once, then used by every slice.

| ID | Task | Level | Now |
|---|---|---|---|
| U-1 | One save button: "Saving…" in its place, then ✓ "Saved", or the reason beside it with "Try again" | 1 | Only the product row does this today. Most buttons only turn grey; results appear up to 400 px away. Export CSV shows nothing |
| U-2 | One way to show an item leaving, arriving or moving lists | 1 | A confirmed order and a tab change jump; windows and the side menu move well |
| U-3 | One "are you sure" rule: ask before what customers see or what cannot be undone; offer Undo for the rest | 1 | Differs per screen; staff Takedown, Publish schedule and Approve ask nothing |
| U-4 | One unsaved-changes mark and one question on leaving | 1 | None on Products; typing is also lost when the session ends |
| U-5 | One state line: live / changes not published / not live, and one Publish | 1 | "Saved privately" is unclear; "Publish products" and the page's Publish are two buttons |
| U-6 | Empty, loading, failed and offline states with a reason and one next step | 2 | "Reload" is advised with no button; the preview has no retry |
| U-7 | The floating + covers rows, numbers and text on phones | 2 | Home, Products, Stats, Loyalty, order card |
| U-8 | **Done on Products 2026-12-26, not live** (the card waits while the screen has bottom buttons); Pager, Share and Pages not changed. The first-visit tour card covers the main button | 2 | Pager, Share, Pages |
| U-9 | One word for one thing, one Arabic register, café time everywhere | 2 | "Open" is a state and a button; Stats/Analytics; Ring/Alerts; UTC dates; mixed formal and everyday Arabic |
| U-10 | Locks and permissions say what is locked, why, and how to ask | 2 | Members and lower tiers see actions they cannot use; the lock card has no contact button |
| U-11 | Spinners respect reduced motion; tap targets at least 44 px; 320 px and 200% text without cut words | 3 | Some do not |

## 2 Orders: cashier, order card, waiter, pager, history

Inventory: `cashier.md`, `waiter-and-pager.md`, `ownerhome.md` §8 to §10.

### Cashier phone

| ID | Task | Kind | Level | Proof | Ref |
|---|---|---|---|---|---|
| O-1 | The home mixes orders, stamps and stopping orders. Orders first; the others one step away | Crowded | 1 | B | element table |
| O-2 | 12 orders take 25 presses. Aim for one press each with the items visible | Speed | 1 | B | C10-c |
| O-3 | The next order comes back about 2 seconds after Confirm | Speed | 1 | B | follow-up 1 |
| O-4 | "Being made" shows no items; opening is needed to see them | Missing | 1 | B | follow-up 4 |
| O-5 | An open order appears as a card and again in the list; the reopened card offers Confirm and Ignore again | Duplicate | 1 | B | C10-a |
| O-6 | A new order replaces the open one with no message | Misleading | 1 | B | follow-up 5 |
| O-7 | Done, not live: the cashier's red screen keeps the order and says the customer cancelled, with one button to go on (the owner's own ring still closes). Customer cancels while it rings: the ring vanishes with no word | Missing | 1 | B | C7-a |
| O-8 | Customer tries to cancel after confirm: refused, cashier not told | Missing | 2 | B | follow-up 6 |
| O-9 | Done, not live, checked 2026-12-26: cancelling is in the opened order on purpose ([spec](CASHIER.md), Ready: "Picked up" and "Cancel order" within 24 hours); a row only opens it. After Ready the row only says "Close"; cancelling from the list is gone | Missing | 1 | B | C11-a |
| O-10 | Alerts blocked: "Turn on" does nothing and does not say how to allow them. Nothing warns when alerts are off and the app is closed | Missing | 1 | B, C | C5-a, C5-b |
| O-11 | Done, not live ([spec](CASHIER.md)): a photo of the code, and steps to allow the camera. Camera refused: no way to type an order code or free-item code | Missing | 1 | B | C14-a, C15-a |
| O-12 | Done, not live ([words](CASHIER.md)). "Got it" does not confirm; say what happens next | Misleading | 1 | B | feedback F22 |
| O-13 | Done, not live ([words](CASHIER.md)). "Ring gate" is a yellow page with no button; "Turn on ring" and "Turn on" alerts compete | Purpose | 2 | B | C3-a |
| O-14 | Confirm and Ignore act at once with no undo | Missing | 2 | B | C10-b |
| O-15 | "Ignore (fake order)" is on every order | Words | 2 | B | ownerhome §8 |
| O-16 | The "Not confirmed" pill covers "Find card"; the queue window covers the stamp fields | Layout | 2 | B | C3-c, C9-a |
| O-17 | Newest order last and below the fold in the ring and the list. Keep oldest first for making; show that a new one came | Missing | 2 | B | C8-b |
| O-18 | A known customer without a name reads "New guest" | Misleading | 2 | B | C17-a |
| O-19 | Done, not live: a request that gets no answer says "No connection", and a sign-in the server refuses says it ended; a held Confirm already said the order is not answered yet. No internet and an ended sign-in share one message; say the order is not confirmed yet | Misleading | 2 | B | C17-b |
| O-20 | Done, not live, seen in the running app 2026-12-26: a line under the new stop says until when one can still arrive, also under the closed row on Pager devices (chosen 2026-12-25). After "Stop orders" a delivery or pickup is still taken for 2 minutes, by design. Say so | Misleading | 2 | C | corrections |
| O-21 | Done, not live. No sold-out control on the cashier phone | Missing | 2 | B | missing 7 |
| O-22 | Done, not live. The flag text says "this phone"; the rule is by address | Words | 3 | C | follow-up 6 |
| O-23 | At 1280 px the queue is one stretched column | Layout | 2 | B | follow-up 10 |
| O-24 | Done, not live. PIN digits typed while the server answers are lost | Bug | 3 | C | C2-a |
| O-25 | Done, not live ([spec](CASHIER.md), "Ring"). With several new orders the red screen only counted them; confirm them one after another without leaving it | Speed | 1 | B | owner, 2026-12-26 |

Keep: typed numbers survive a ring; orders stay for the next shift; oldest first with "Due now"; cancel also takes the stamp back.

### Order card in the owner app, and pager devices

| ID | Task | Kind | Level | Proof | Ref |
|---|---|---|---|---|---|
| O-30 | Done, not live. The order opens on top of the Pager devices settings. Give an order its own screen | Purpose | 1 | B | pictures oa1 to oa12 |
| O-31 | Done, not live. One main button per step: Confirm, then Ready. Today "Send on WhatsApp" and "Ready" are both black | Competing | 1 | B | oa1 |
| O-32 | Done, not live. Without loyalty the card closes on Confirm, taking Ready and Cancel with it, and says nothing | Missing | 1 | B, C | P-F26, P-F29 |
| O-33 | Done, not live. Confirm also adds the stamp; make that visible before the press | Feedback | 2 | B | P-F27 |
| O-34 | Done, not live. Orders older than 24 h hide Ready and Cancel with no reason | Missing | 2 | B | P-F28 |
| O-35 | With counter mode off, a new order changes nothing on the owner's page; with it on, the ring covers the screen, even while typing | Missing | 1 | B | ownerhome §7 |
| O-36 | Done, not live ([spec](PHONES_SCREEN.md)). Pager devices has four separate Saves plus limits, tables, ready times and stop orders on one page | Crowded | 1 | B | feedback part 5 |
| O-37 | Done, not live (2026-12-26): the owner's "Turn off" beside a cashier phone asks first. On the cashier phone itself "Leave cashier mode" already needs a manager's PIN. Turning cashier mode off asks nothing and opens the full app | Missing | 1 | B | Help spec list |
| O-38 | Done, not live: the two lines are "Ready time" and "Late after". Two "minutes" settings for ready time read alike | Words | 2 | B | P-F11 |
| O-39 | Done on the owner's phones page, not live. Blocked or unsupported phone: button is grey with the reason elsewhere | Feedback | 2 | B | P-F2 |
| O-40 | Part done: shared tables are said under the phones list, not on each row; a waiter's tables can still be set on Loyalty too. Shared tables are not marked on the phone's row; waiter tables may be set in two places | Duplicate | 2 | B, C | P-F24, W-F11 |
| O-41 | The owner cannot see which phone rang, or that a phone stopped ringing | Missing | 2 | C | P-F15, P-F6 |

### Waiter page

| ID | Task | Kind | Level | Proof | Ref |
|---|---|---|---|---|---|
| O-50 | Done, not live: the page now says so. "Done" hides the card on that phone only | Misleading | 1 | B | W-F2 |
| O-51 | No alert for a new order on a phone that only has this page | Missing | 1 | C | W-F1 |
| O-52 | A wrong or repeated card cannot be removed | Missing | 1 | B | W-F4 |
| O-53 | Cancelled or changed orders are not shown; two waiters cannot see each other's work | Missing | 2 | C | W-F6, W-F9 |
| O-54 | 13 cards are 5.6 screens, with no count or search | Crowded | 2 | B | W-F5 |
| O-55 | A new or lost phone starts empty | Missing | 2 | C | W-F8 |
| O-56 | Done, not live. The owner has no visible way to give a waiter this page | Missing | 2 | C, unsure | W-F10 |
| O-57 | No "call the waiter" or "bill" request from a table | Missing | 2 | C | W-F7 |
| O-58 | Arabic uses «الضيف» here and «العميل» elsewhere; the page has an invalid `font` line | Words | 3 | B | Help spec list |

Built on 2026-12-24, not live ([spec](WAITER_SCREEN.md)): O-52, O-58, and the count and short rows of O-54 (no search). O-50 was closed on 2026-12-25 by saying so on the page.

### Order history

| ID | Task | Kind | Level | Proof | Ref |
|---|---|---|---|---|---|
| O-60 | No money total for the day. **Built 2026-12-24, not deployed** | Missing | 1 | B | §10 |
| O-61 | No cancelled list or count, and no filter by result. **Built 2026-12-24** as counts and grey lines, not a filter | Missing | 1 | B | §10 |
| O-62 | History is on this phone only (60 days, 5,000 orders); no reminder before changing phone. **Built 2026-12-24, not deployed:** orders are read from the server for 45 days | Missing | 1 | B | §10 |
| O-63 | The "keep" notice takes a third of the screen and the opened order pushes the list 2.7 screens down. **Built 2026-12-24:** the notice is gone and an order opens in place | Crowded | 2 | B | §8, §10 |
| O-64 | "Check", "Ignored", "Stamped" are not explained; Clear history sits beside Download. **Built 2026-12-24** in part: the states are said in words and Clear is apart from Download | Words | 2 | B | §10 |
| O-65 | Each phone keeps only the orders it received, so the owner may see none, and the cashier phone has no page for old ones. Showing them everywhere means keeping orders on the server: bring the owner options and costs. **Built 2026-12-24, not deployed** ([HISTORY_SCREEN.md](HISTORY_SCREEN.md)) | Missing | 1 | C | order-history/store.ts |
| O-66 | The delivery form asked for a name (optional) but the order sent to staff phones dropped it. **Done 2026-12-24:** the name is required and reaches staff; an order from an older saved page without one is still taken | Bug | 1 | B | site/phone.js, site/cart.js |
| O-67 | Links drawn as buttons (`buttonVariants` without `cn`) lose their outline, so WhatsApp and Call look like plain text. Done, not live: the last outline link, "Send your order is ready on WhatsApp" (Orders and cashier), has its line again; WhatsApp and Call on the order page are filled buttons and already looked like buttons | Bug | 2 | C | shared button.tsx |

## 3 Products, photos, planned changes

Inventory: `products.md`. Chosen shape, built (not live): [PRODUCTS_SCREEN.md](PRODUCTS_SCREEN.md).

| ID | Task | Kind | Level | Proof | Ref |
|---|---|---|---|---|---|
| P-1 | **Done 2026-12-26, not live:** a menu with nothing to show says so. "Published. Your customers see it now." shows for an empty menu, and beside "Your newest changes are not included" | Misleading | 1 | B | P1, P4 |
| P-2 | **Done 2026-12-26, not live:** nothing is said while the switch is off, on the product page and in the page editor's item window. "Guests see it as sold out" is written under every product, sold out or not | Misleading | 1 | B | P8 |
| P-3 | No search or filter; 100 products are 10,698 px long; rows have no photo | Missing | 1 | B | P1 |
| P-4 | One price is 4 presses with Publish, and no way to change many. Put price on the row | Speed | 1 | B | P2 |
| P-5 | Moving a product from place 40 to 1 is 39 presses | Speed | 2 | C | R7 |
| P-6 | **Built 2026-12-26, needs a separate test** ([spec](PRODUCTS_SCREEN.md); the other end time and the Actions button are not part of it). Sold out: no list of today's items, no "all back", no other end time than 4 AM; "Mark items sold out" in Actions only scrolls | Missing | 1 | B | P8, R2 |
| P-7 | Two product editors and two category editors with different fields and rules. Aim for one; the field comparison is in the inventory | Duplicate | 1 | B, C | P1, P7, P15 to P18 |
| P-8 | The open product is about 2 screens, with everything at one level | Crowded | 1 | B | R7 |
| P-9 | Products, Add product, Categories and Suggested fields share one long page; Add is below the whole list | Crowded | 1 | B | P1, P5 |
| P-10 | **Built 2026-12-26, needs a separate test** ([spec](PRODUCTS_SCREEN.md)). No undo after delete; "You can't get it back" | Missing | 1 | B | P1 |
| P-11 | **Done 2026-12-26, not live:** the other changes are loaded, what was typed is kept on top (a field changed in both places is named), and pressing again saves. Changed by someone else: "Not saved. Try again" cannot work, no Reload button, typing is lost | Misleading | 1 | B | P2 |
| P-12 | **Done, checked 2026-12-26:** the add window says the limit is 300. At 300 products the add only says "Something went wrong"; the limit is never shown | Misleading | 1 | B | P1 |
| P-13 | **Done 2026-12-26, not live:** one Save still saves everything; a product's page now names the other products it will save. Saving one product also saves unfinished edits on others | Misleading | 2 | C | P2 |
| P-14 | **Done, checked 2026-12-26:** the choice window names what is missing and drops empty rows. An empty choice blocks the whole save with a message that names nothing | Bug | 2 | B | P7 |
| P-15 | **Done 2026-12-26, not live:** "Remove photo" and our own upload button; the second crop says what it is for. A photo can be replaced but not removed; every new photo needs two crops with no reason shown | Missing | 1 | B | P12, P13 |
| P-16 | **Done 2026-12-26, not live:** photos are named after their item and the library says why a used one has no Delete. Open: no link to the place that uses it. Photos are all "Item photo"; a used photo has no Delete, no reason and no link to where it is used | Misleading | 1 | B | P14 |
| P-17 | The add form needs both languages, the page editor only one | Duplicate | 2 | C | P5 |
| P-18 | A category with products cannot be deleted and offers no way to move them; categories save separately with no unsaved mark | Missing | 2 | B, C | P6 |
| P-19 | Menu import is hidden inside the page editor | Missing | 2 | C | P19 |
| P-20 | The result of Publish, Duplicate, Move and Delete shows at the top, away from the press | Feedback | 2 | B | P1, P4 |
| P-21 | Page editor: Delete ends the offer before the product is deleted; removing the last size row deletes the chart | Bug | 2 | C | P15, P17 |
| P-22 | Planned changes: the form opens under the whole list; only weekly hours repeat; time zone is typed by hand; "No end date" runs forever | Crowded | 2 | B, C | P20, P21 |
| P-23 | Product offers end after 7 days; only a small hint in the box says so | Misleading | 1 | B | R1 |

Keep: Sold out is 2 presses and live at once; the Save button on a product row already changes to "Saved" in its place within half a second (use it as the start for U-1).

## 4 Page editor

Inventory: `editor.md`.

Step 1 of [PAGE_EDITOR_SCREEN.md](PAGE_EDITOR_SCREEN.md) is built (not live): first screen, several days at once, publish states. "Name, logo and cover", "Photos" and the four lists (services, reviews, locations, questions) are built too. Step 1 covers E-1 (the style card is in the page view only) and the closed-days part of E-10; Photos covers the photo part of E-10 (Undo). E-2, E-6, E-8 and E-11 are marked in the table. The other rows are not marked here.

| ID | Task | Kind | Level | Proof | Ref |
|---|---|---|---|---|---|
| E-1 | On first open the style picker takes about 500 px on a phone; on a computer the preview starts at y 770 of 800 | Crowded | 1 | B | E-F3 |
| E-2 | Done, not live. Edit never shows which changes are not live yet; "Saved privately" reads as finished | Misleading | 1 | B | E-F2 |
| E-3 | No undo, no older version, no way to take the page offline, no way to change the style again | Missing | 1 | B, C | E-F8 |
| E-4 | Order types, times and charges are reached only by putting an item in the cart | Purpose | 1 | B | round 3 |
| E-5 | The order-times question comes before "this page is not ready" | Misleading | 2 | B | E-F6 |
| E-6 | Done, not live. Publish failed or changed elsewhere: no Try again, no Reload button; the top line still says "Saved privately" | Feedback | 1 | B | E-F34, E-F35 |
| E-7 | Preview fails, slow or offline: no message, no retry | Missing | 2 | B | round 2 |
| E-8 | Done, not live. Phone top bar: language, Edit, Customer view, Publish and Actions compete; icons are 40 px | Competing | 2 | B | E-F4 |
| E-9 | At 320 px titles and style names are cut; name-window lesson hides its label | Layout | 2 | B | E-F5 |
| E-10 | Deleting a photo, special date or offer acts at once; "Same hours every day" opens closed days | Feedback | 2 | B, C | E-F13, E-F14 |
| E-11 | Done, not live. Time zone is a list of about 400 English names with no search | Layout | 2 | B | E-F17 |
| E-12 | Offers: an unfinished offer looks like a saved one; no preview in the cart; offers end after 7 days with nothing saying so | Misleading | 1 | C, B | E-F19, E-F22, Help list |
| E-13 | Service card has seven groups; stars and ".0 to .9" chips look like two ratings | Crowded | 2 | B | E-F16, E-F18 |
| E-14 | Translation: two different counts for missing texts | Misleading | 2 | B | E-F23 |
| E-15 | Not editable: "Share profile", "Find your next favorite", "SEE MORE", year, "Powered by" | Missing | 3 | B | E-F27 |
| E-16 | Edit pill covers the toolbar; contact and Wi-Fi pills overlap; dragging on a computer opens a card; opens slightly scrolled | Bug | 2 | B | Help spec list |
| E-17 | Loyalty, palette, style, logo, cover and Wi-Fi changes travel with any publish and are not marked | Misleading | 1 | B | Help spec list |
| E-18 | English day names in the Arabic hours window; mixed Arabic register in notices | Words | 2 | B | E-F7 |

## 5 Home, menus, share, Wi-Fi, plan

Inventory: `ownerhome.md`. Chosen shapes, built and not live: [Home](HOME_SCREEN.md), [menus](MENUS.md).

| ID | Task | Kind | Level | Proof | Ref |
|---|---|---|---|---|---|
| H-1 | Done, not live. Home says nothing about: page live or not, changes not published, no staff phone ready, orders waiting | Missing | 1 | B | §6, §9 |
| H-2 | Done, not live. Home is about 2 screens; "What do you want to do?" repeats the side menu and the + menu | Duplicate | 1 | B | §5, §6 |
| H-3 | Done, not live. "Copy the editing link" and "Copy workspace link" are one link, and not the customers' one | Misleading | 1 | B | §5 |
| H-4 | "Get your QR code" is ticked by opening the page | Misleading | 2 | B, C | §6 |
| H-5 | Done, not live. Team members get an owner's Home with actions they cannot use | Misleading | 1 | B | §15 |
| H-6 | Done, not live. If the business list fails, orders disappear from Home and the menu with no message | Misleading | 1 | B | §10 |
| H-7 | Done, not live. The side menu, + menu and Actions overlap. Decide what each is for | Duplicate | 1 | B | §1 to §5 |
| H-8 | Many businesses: no search; switching drops you on Home | Missing | 2 | B, C | §4 |
| H-9 | "Rest of today" done, not live (it names 4 AM and the café's clock). Open: a reminder away from Home (not built, no new reminder). Stopped orders: no reminder away from Home; "Rest of today" ends at 4 AM and does not say so | Missing | 2 | B | §7 |
| H-10 | Done, not live (below). Share, print and download stay on while the page is not live | Misleading | 1 | B | §11 |
| H-11 | Done, not live (one line in the form; pages get it at their next publish). Wi-Fi form has no privacy line for customers | Missing | 1 | C | §12 |
| H-12 | Done, not live (café's days and times; rows stack on a phone; "Wi-Fi setup" and the sign-ups link to each other). Wi-Fi sign-ups: date cut at 390 px, UTC dates, raw errors; "Wi-Fi setup" and "Wi-Fi sign-ups" are apart | Layout | 2 | B | §12 |
| H-13 | Words, date and new address done, not live. Open: no preview of the address before sending. Page link: raw "approved", raw timestamp, new address not shown, no preview | Words | 2 | B | §13 |
| H-14 | Plan & usage holds the page style picker | Purpose | 1 | B | §14 |
| H-15 | Done, not live (below). Over the photo limit: "remove 19 first" with no list of which | Missing | 2 | B | §14 |
| H-16 | "Tier 1" to "Tier 4" do not say what the owner gets | Words | 2 | B | §14 |
| H-17 | No activity list (who changed what) | Missing | 2 | B | missing |

### Chosen 2026-12-26: photo limit list and no QR before the page is live

The owner's condition: no added cost. No new saved data, no database change, no added read or write in normal use.

**H-15, which photos to remove.** For an owner over the plan's limit, for example after moving to a smaller plan: today the message says how many, not which.

- One button under the warning on Plan & usage: "See which photos to remove". `GET /media` is read only when it is pressed.
- The list: "Remove 5 to add a new one", "You have 69, your plan holds 65. Logo and cover don’t count.", then the photos that count, grouped by place, each with its name, its place and "Open".
- Counted: used photos (`referencesCount` above 0) other than the logo and cover, told apart by their size (`mediaUse`). To open the exact product, return its id from the same subquery that gives `itemTitle`.
- "Open" goes to the place where the photo is removed. A product already has "Remove photo" (P-15).
- The plan number is the fullest page's. With branches the list is the open page's: say so when that page is not the one over.

Built (`apps/owner/plan-photos.tsx`): the list reads `GET /media?counted`, the limit's own rule on the page's photo uses (`domain/counted-photos.ts`), in place of telling logo and cover apart by size, so a logo also shown in the gallery is listed, and each photo names every place that keeps it. A photo the plan cannot reach (tier 1: products and offers) has no "Open"; the list says to message NexTap. A product's extra photos and choice photos are removed on the product page, under "More photos".

**H-10, no QR before the page is live.** For a new owner before the first publish, or a page that was turned off: today the code prints anyway under one small warning.

- When `page.live` from `GET /share` is false: no QR picture, no Share, Print, PNG or SVG. In the code's place: "No QR code yet", "Your page is not live. Publish it, then print or download the code."
- One main button, "Publish your page" (to Your page, as Home's button does). "Copy link" stays. A turned off page is also not live and the owner cannot publish it: if the same share row can say so with no extra read, show Home's "turned off" words and NexTap contact instead.
- A live page's screen is unchanged.

Built: the turned off words come from the same read (`turnedOff` on the share row). Open: the two Share lessons still expect the buttons, so they need a line for a page that is not live (lessons step).

## 6 Loyalty, team, sign-in, help

Inventory: `loyaltyteam.md`.

| ID | Task | Kind | Level | Proof | Ref |
|---|---|---|---|---|---|
| L-1 | Done, not live. The page is 3.7 screens, 5.2 with 12 cashiers: rules, cashiers, phones and fixes together | Crowded | 1 | B | round 2 |
| L-2 | Done, not live. A cashier cannot be renamed (the server allows it) or removed (no route) | Missing | 1 | B, C | L1-3 |
| L-3 | Done, not live. A cashier locked by wrong PINs is not shown; "New PIN" unlocks them but nothing says so | Missing | 1 | B | round 2 |
| L-4 | Done, not live. The owner cannot give or take back a free item, or move a customer to a new number | Missing | 1 | B | L1-4, M-4 |
| L-5 | Done, not live. Turning loyalty off with stamped customers gives no warning | Missing | 1 | B | round 2 |
| L-6 | Done, not live. "Fix the boxes marked in red" with no red box when the minimum is too high | Feedback | 2 | B | round 2 |
| L-7 | Done, not live. "Last 14 days" shows an all-time card count; days without stamps are missing | Misleading | 2 | B, C | A6-F3, A6-F4 |
| T-1 | Done, not live (as "Stop all access"; a person stays listed). No "Remove from team"; every permission must be unticked | Missing | 1 | B | T1-4 |
| T-2 | Done, not live. An expired invitation looks waiting | Misleading | 1 | B | T1-2 |
| T-3 | Done, not live. Results of Resend, Revoke and Save access show at the top | Feedback | 1 | B | T1-1 |
| T-4 | Done, not live ([spec](TEAM_SIGNIN_SCREEN.md)). Access removed while working: "Reload" does not help; no way to ask the owner | Missing | 2 | B | T3 |
| T-5 | Done, not live. Build first. Taking a helper's orders away leaves their connected phone getting every new order. List the phones with Remove in the same step ([spec](TEAM_SIGNIN_SCREEN.md)) | Missing | 1 | Local test | TEAM_SIGNIN_SCREEN |
| G-1 | Sign-in problems share one title; a lost connection reads as a bad invitation | Misleading | 1 | B | A1-1, A2-1 |
| G-2 | Signed out while working: typed text is lost | Missing | 1 | B | S3-1 |
| G-3 | No account page: change email or phone, sign out other devices | Missing | 2 | C | M-7 |
| G-4 | Cashier phone picker with many businesses has no search | Crowded | 2 | B | L4-1 |
| K-1 | A lesson does not continue after a reload | Missing | 2 | B | round 2 |
| K-2 | After a failed save the lesson can point at the wrong box | Misleading | 2 | B | H6-1 |
| K-3 | App screens done, not live. Open: Help and lesson texts, the lesson offer bar included. Help Arabic is everyday Arabic, the app is formal. Choose one | Words | 2 | B | round 2 |

## 7 Numbers (analytics)

Inventory: `analytics.md`. Owner side built 2026-12-25 ([ANALYTICS_SCREEN.md](ANALYTICS_SCREEN.md)): N-1, N-2, N-3, N-6 done, N-7 done for the owner app; open: an all-branches view (N-5, needs a new read) and N-8 (staff app). The staff app's part of N-1, N-6 and N-7 is words only, built 2026-12-26; its Wi-Fi sign-up date filter still counts UTC days and says so.

| ID | Task | Kind | Level | Proof | Ref |
|---|---|---|---|---|---|
| N-1 | "Phone 40" is taps, "Espresso 55" is card opens. Say so in the label | Misleading | 1 | B | A1-F1, A1-F2 | Done, not live |
| N-2 | Busiest hours count ignored and cancelled orders | Misleading | 1 | C | A2-F1 |
| N-3 | "Last 7 days" includes today, which has no numbers until tomorrow | Misleading | 2 | B | A1-F4, A2-F2 |
| N-4 | No "today", no comparison, no choice of days, no download | Missing | 1 | B | M1 to M4 |
| N-5 | Main page of a chain shows no orders; no all-branches view | Missing | 2 | B, C | A2-F3, M7 |
| N-6 | Deleted items read "Menu item"; Arabic zero looks like a dot; + covers numbers | Layout | 2 | B | A1-F15, A1-F9 | Done, not live |
| N-7 | Owner, staff and sign-ups use three different day clocks | Misleading | 2 | B | A1-F19 | Done, not live |
| N-8 | Staff Analytics is per business, only three buttons, and exports them | Misleading | 2 | B | A3-F3, A3-F7 |

What the data allows:

| The owner asks | Today | Needs |
|---|---|---|
| Orders per day, compared with last week, busiest days | Stored, not shown | A screen only |
| Delivery, pickup, on-site | Stored, not shown | A screen only |
| Ignored, cancelled by the customer, median time to confirm | Stored, not shown | F-6 first |
| Sales money, average order, best sellers | Order details kept about 2 days | A new daily total (database change: owner's decision) |
| By cashier or table | Kept about 2 days | Same |
| Visitors, how many ordered, which offer or QR worked | Not collected | New counting (owner's decision, privacy) |

## 8 NexTap staff app

Inventory: `staffapp.md`.

Plain bugs fixed 2026-12-25 (no design change): S-8 (dropdowns, page kind and visibility, sign-up field names; card rows and number fields still wait for a design), S-11, S-12 (publish and visibility lines), S-15 (the old link is said to stop; a delivered state needs new data), S-16 (business directory), S-17. Also: saved lines that vanished with the reload, "Load more" replacing the cards, and staff search by role word. The rest of this table waits for the owner's picks.

Plain words finished 2026-12-25 (no design change): the screen "Profile factory" is **Page details** and "Owner grants" is **Owner invitations**; server, slug, revision and grant words are gone from staff screens; a change recorded without a name reads "Page changed", not an ID; a card that is turned off can no longer be offered for assigning, and turning one off says it cannot be turned on again here. From the separate test: **Save draft** stays grey and names an empty announcement language or time zone, and a business name typed but not saved survives leaving Settings and coming back.

Gaps closed 2026-12-26 (words and the shared parts only): S-7, a new change no longer reads "Saved as a draft"; S-8, what a role can do reads as plain actions, not permission names; N-1, the staff tap report says a press is not a call or a sale; N-6, a button or item that left the page reads "Removed button" or "Deleted or hidden item", as in the owner app; N-7, the report says its days are counted on the page's own clock and names it; S-17, a new planned change starts on the picked page's time zone (not always Cairo) and the list names the zone in words. S-10 was rechecked with an auditor: each button is grey with its line, and the service refuses the writes. Locally, `NEXTAP_LOCAL_BROWSER_IDENTITY=staff` makes every request an administrator, so check roles without it. Not yet checked by a separate tester.

Picked 2026-12-26, S-8, the card screen: one short row per card (serial, the page it opens, batch, state); a press opens a bottom sheet with **Page this card opens** (by name), the reason, **Assign card**, **Replace card**, **Deactivate card** and **Not now**. Each of the three asks first, in the same sheet. The card ID and revision boxes go (the app fills them), and the list filters by page name. Not picked: the same fields opening inside the list. Built 2026-12-26.

Picked 2026-12-25, S-1, closing a café's page: keep three buttons and ask before acting. The page screen says "Who can open this page" and how it is now, with **Open it**, **Hide for now** and **Turn off** (the current one greyed). Each press opens a bottom sheet with the page's name, what happens to customers and the owner, the reason, one confirm button and one way out. Nothing changes before the confirm. Not picked: one status line with both ways inside a sheet. The other one-press actions in S-1 were picked later the same day (below).

Picked 2026-12-25, S-3 and S-14, a business left with no page: a button on the business's first screen. It says there is no page yet and customers have nothing to open, with one button, **Add its main page**, that opens a bottom sheet (business type, page name, page address, the time zone as a closed line; **Create the page** or **Not now**). After it: the main page's address, "Not published yet" and **Open the page**. The new-business form can also start another business after a half-finished one. Not picked: the same form on Branches and pages. The screen says "business", not "café", as the app does.

Picked 2026-12-25, S-1, a request for a new web address: **Approve** and **Reject** on each waiting request, under the title "New address requests". Each press opens a bottom sheet with both addresses, what happens, "Your reason", one confirm button and **Not now**. Approving: the new address starts working and the old one keeps working; the owner sees the reason. The "Select request" step and the page revision box go (the app fills the revision). Not picked: today's steps with a question added. Built 2026-12-25; a decided request shows only the address that was asked.

Picked 2026-12-25, S-1, the last three one-press actions: ask before all three, with a bottom sheet and **Not now**. Publishing a planned change says what it is and when customers see it (**Publish it**). Archiving a colour set says it cannot be picked, copied or brought back and that pages using it keep their colours (red **Archive the colours**). Assigning a card says which page a tap or scan opens from now (**Assign the card**). Nothing else on those screens changes. Not picked: ask only before archiving. Built 2026-12-25 (`screens/confirm-sheet.tsx`); the card sheet shows the page's name when a listed card already opens that page, else its ID, so it adds no request. Not yet checked by a separate tester.

Fixed 2026-12-25 (no design change): a double press on a confirm button sends one request; a second person answering a new-address request reads that it was already answered; S-9, a grey button now says underneath what is still needed (new business, missing main page, reason sheets and dialogs, planned change, card, branch, colour set, plan, business name, and the main page's Archive and a turned-off page's Publish). Buttons that are grey only because nothing changed yet (save type, layout, QR look, time zone, order charges) say nothing. Not yet checked by a separate tester.

Picked 2026-12-25, S-4, a publish that fails: the reason and **Try again** sit in a red box right under **Publish saved draft**; after it works the same place says it was published. Not picked: a bar stuck to the bottom of the screen. Built 2026-12-25. Support & recovery cannot list failed publishes: nothing records them.

Picked 2026-12-25, S-2, a plan change: **Update plan** first asks in a bottom sheet with the business name, how many live pages change now, what stops, what starts and the photo limit; **Change the plan** or **Not now**. Not picked: a warning above the button and one press. Built 2026-12-25; the answer after the change ("Plan updated …") now stays on screen, it used to vanish when the page read itself again. Colours are not named: every tier keeps them.

Picked 2026-12-25, S-6, a new business: the list is only a list, and **New business** opens its own screen with Back (plan as four buttons, the time zone as a closed line). Not picked: a sheet over the list. Built 2026-12-25.

Picked 2026-12-25, S-5, the business Overview: it shows what is live (business status, recent activity, pages) and one **Business settings** line that opens Settings; brand, QR code, plan, name and archive are only in Settings. Not picked: keeping them on Overview folded into lines.

Picked 2026-12-25, S-7, a planned change: the schedules screen is the page picker, **New planned change** and the list; New and **Edit** open the form on its own screen with Back, and saving returns to the list. Not picked: the form opening under the button.

Picked 2026-12-25, S-10, no right: an action the staff role may not use stays visible, grey, with a line underneath naming the role and who to ask. Not picked: hiding it.

| ID | Task | Kind | Level | Proof | Ref |
|---|---|---|---|---|---|
| S-1 | Takedown, Publish schedule, Approve/Reject, Archive palette and Assign card act on one press | Missing | 1 | B, C | S32, S59, S78, S39, S73 |
| S-2 | A plan change republishes live pages; small text says so, nothing asks | Feedback | 2 | B | S24 |
| S-3 | A failed page create leaves a business with no page and a form that cannot start again; no other screen creates a main page | Bug | 1 | B | S4, S5, S14 |
| S-4 | A failed publish has no repair button; Recovery is read-only | Missing | 1 | B | S30, S31, S77 |
| S-5 | Overview repeats all of Settings (about 2,800 px) | Duplicate | 1 | B | S13, S16, S27 |
| S-6 | Business list and the full create form share one page | Competing | 1 | B | S6 |
| S-7 | The schedule form is always open; "New schedule" is a title | Competing | 1 | B | S57 | Done, not live |
| S-8 | Permissions, page kinds, card states, fields and IDs appear as raw English codes, in Arabic too | Words | 1 | B | S43, S18, S66, S69 to S71, S80 | Done, not live |
| S-9 | Grey buttons with no reason | Feedback | 2 | B | S7, S26, S46, S58, S79 |
| S-10 | People without the right see full forms, then "forbidden" | Misleading | 2 | B | S10 | Done, not live |
| S-11 | Order charges card disappears when it fails to load | Misleading | 2 | C | S34 |
| S-12 | "Publish accepted" and "Guests see it after the next publish" do not match what happens | Misleading | 2 | B | S22, S33 |
| S-13 | No list of cafés that need help today (failed publish, expired invite, waiting link request) | Missing | 1 | B | missing 7 |
| S-14 | No undo or filter in the audit log; a card turned off cannot be turned on | Missing | 2 | B, C | S72, S83, S84 |
| S-15 | Invitations: no delivered state; the old link's fate is not said | Missing | 2 | B, C | S49, S50 |
| S-16 | 390 px: search and long names run past the card | Layout | 2 | B | S8 |
| S-17 | Changing the schedule kind drops typed text; dates use the browser's zone | Bug | 2 | C | S60, S61 | Done, not live |

## Missing screens

Screens or places that do not exist today. Each needs the owner's yes before it is designed.

| ID | Screen | For | Why | Tasks |
|---|---|---|---|---|
| X-1 | One order, on its own | Owner, cashier | Orders open on a settings page | O-30 to O-34 |
| X-2 | Is everything ready? (page live, phones ringing, orders open) | Owner | Orders can be refused without anyone knowing | H-1, F-4 |
| X-3 | End of day: orders, money, cancelled | Owner | Asked daily, not answered | O-60, O-61, N-4 |
| X-4 | Sold out today | Owner, cashier | On the cashier phone since 2026-12-25 (O-21), not live; owner list built 2026-12-26, needs a test | O-21, P-6 |
| X-5 | Older versions and undo for the page | Owner | A mistake cannot be taken back | E-3 |
| X-6 | Order types, times and charges, from the menu | Owner | Hidden behind the cart | E-4 |
| X-7 | My account | Owner | Email, phone, other devices | G-3 |
| X-8 | Give a waiter their page | Owner | On Pager devices since 2026-12-25, not live | O-56 |
| X-9 | Type a code when the camera fails | Cashier | Scanning is the only way | O-11 |
| X-10 | Activity: who changed what | Owner | Nothing shows it | H-17 |
| X-11 | Something went wrong (general) | Everyone | Possible blank page | F-16 |
| X-12 | All branches together | Owner with branches | Each branch is separate | N-5 |
| X-13 | Cafés that need help today | NexTap staff | Checked one by one | S-13 |
| X-14 | First day for a new cashier or team member | Cashier, member | No first steps by role | H-5 |

Owner's pick, 2026-12-25: add only X-8, the waiter page's link and QR beside the staff phones, shown only where a waiter page exists. No added cost. X-5 is not wanted now. X-8 built 2026-12-25, not live.

## Misleading screens and words

Every task of kind "Misleading", worst first:
F-4, F-5, O-6, O-12, O-50, H-3, H-10, E-2, E-17, P-1, P-2, P-11, P-12, P-16, P-23, N-1, N-2, then
F-13, F-14, O-18, O-19, O-20, H-4, H-5, H-6, E-5, E-12, E-14, P-13, L-7, T-2, G-1, K-2, N-3, N-7, N-8, S-10, S-11, S-12.

## Lessons that change with each slice

76 lessons and 17 page tours exist. Each points at `data-help` marks (`apps/owner/help/anchors.ts`); the full list per lesson is in `inventory/loyaltyteam.md`, "Lesson and tour table". The core idea of Help stays.

| Slice | Lessons and tours to update |
|---|---|
| Orders | pager, counter-mode, table-count, counter-phone-off, cashier-mode, counter-name, counter-ring, counter-stamp; tours: pager-devices, order-history; the cashier Help topics |
| Products | change-price, add-, copy-, delete-, hide-, move-, order-products, product-photo, -words, -choices, -details, sold-out, sold-out-choice, the four category lessons, publish-products, page-delete-photo, plan-offer, planned-*; tours: catalog, media, schedules |
| Page editor | all `page-*` lessons, change-, end-, make-offer, order-charges, order-types; tour: pages |
| Home and the rest | share, share-link, page-link, signups, signup-delete, wifi, wifi-details; tours: overview, share, leads, wifi, requests, usage |
| Loyalty and team | add-cashier, add-manager, change-pin, cashier-off, waiter-tables, fix-stamps, free-item, group-stamps, loyalty-setup, minimum-order, remove-guest, stamp-limits, stamps-off, invite-*, member-access; tours: loyalty, collaborators |
| Numbers | tour: analytics |

After each slice: remake the pictures with `node scripts/help-shots.mjs` (about 8 minutes).

## Order of work

The owner approved starting with step 1 and chose the cashier design; the order of the later steps was shown to them and can still change.

State on 2026-12-24: step 1 done (F-4 built after the cashier page, not live). Step 3 started: cashier page and waiter page built (not live), one-order screen, connected phones and order history styles chosen (not built). Step 4 started: the Products list, product page, add window and category editing built (not live). All other steps not started.

| Step | What | Why here |
|---|---|---|
| 1 | **Fix first** (F-1, F-19, F-2 to F-8, then the rest of section 0) | Money and orders, small changes, no design needed |
| 2 | **Shared parts** (U-1 to U-6) | Every page uses them |
| 3 | **Orders**: cashier phone, the one-order screen, waiter page, pager devices, history | Busiest work, highest cost of a mistake |
| 4 | **Products** | Changed daily |
| 5 | **Home and menus** | Better after orders and products are settled, as it points to them |
| 6 | **Page editor** | Large; needs the shared Publish and state line |
| 7 | **Loyalty, team, sign-in** | Weekly work |
| 8 | **Numbers** | First version from stored data; money after the owner's decision |
| 9 | **NexTap staff app** | Used by NexTap only |
| 10 | **Onboarding** (built, [design and build plan](ONBOARDING.md); separate test of the switch not done) | Reuses the finished parts; all three parts of the drawings approved 2026-12-26 |

Each step: pictures to choose from, spec, build, tests, real pictures in both languages, lessons, documents, commit.

## Decisions for the owner

1. Order of the later steps: keep it?
2. Which missing screens (X-1 to X-14) do we add?
3. ~~Do we start saving daily sales totals (a database change)?~~ Decided 2026-12-24: yes, then full orders for 45 days, see [HISTORY_SCREEN.md](HISTORY_SCREEN.md). Built, not deployed.
4. ~~No staff phone connected (F-4)~~ Decided 2026-12-24, see section 0.
5. Help and app Arabic: formal or everyday? Answered 2026-12-25: formal and simple ([spec](TEAM_SIGNIN_SCREEN.md)).
6. Should a waiter's "Done" be seen by the cashier and other waiters (O-50, O-53)? Coordinator's choice, 2026-12-25 (the owner can change it): no, it stays on that waiter's phone and the page says so. Built with X-8, 2026-12-25.

## Browser tests that already failed

Same failure on the commit this branch started from (`24da8a90`), so not caused by this work. `tests/e2e/journey-edge.spec.ts`: E7 (the owner's Publish by keyboard gets no answer in 30 s), E8 at 320 px (small tap targets on Products and Loyalty), F1 (no priced service cards on the test cafe's page).

## Not checked

- Real phones, iOS Safari, real notifications, ring sound and vibration, screen readers.
- Order preview after scanning on the cashier phone (camera could not be driven); swipes in "Being made".
- Staff roles other than administrator and auditor.
- Page editor: palette window, Wi-Fi in Customer view.
- Products: category rename and delete in the page editor, menu import, schedules that repeat, run or have ended, what customers see after publishing with an unsaved change.
- Live AI (menu reading, translation): never run, it costs money.
- Numbers after the nightly job on a real café.
- Element lists were made by reading agents and checked by sample; each slice checks its own list against the code again.

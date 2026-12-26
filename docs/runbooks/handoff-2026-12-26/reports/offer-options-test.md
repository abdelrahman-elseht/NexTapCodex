# Offer options retest: report (2026-12-25)

Tested on branch claude/uiux-refactoring. Latest commit seen at the start: 44aa3b69; the repo was pulled to 5935e9d9 for the last runs. No product code changed, nothing pushed, no staging touched. Scratch test files were removed and the repo is clean.

## Passed
- Customer combo with required sizes: Add stays blocked until sizes are picked; total 128.00 EGP for the combo (90+15+5+15+3); cart lines list choices.
- One-item offer with Size and Extras kept: 55 + 15 + 5 = 75 EGP.
- Group cart merge (different combo choices stay apart; same choices add up). Unit test only.
- Waiter code round trip for a combo on the real page.
- Owner: one-item offer make, edit (50), stop: guest page follows each step.
- Owner: Planned changes shows Cairo time; discount type switch keeps the typed value (30); English and Arabic dropdown words correct; "Each product you pick gets this discount..." wording; leave warning "Leave without saving?" shown.
- Price-type offer with 9 items refused at save (invalid_offer_choices). 8 choices: Add disabled until all are picked.
- Waiter scan: open-choice combo gives preview problem "option" and send returns 409 order_flagged, nothing pushed. Full choices priced 115.00 (146.83 with service and tax).
- Guest pager with id and open choices but expectTotalMinor sent: 429 not_orderable, message "Not sent. The choices for Drink 1 need picking again...".
- Offline guest page: "You're offline — showing the last saved version."
- Unit tests (offer-options, cart-order, group, waiter): 121 passed.

## Failures and gaps (with steps)
1. Guest pager accepts a combo with no required choices (no expectTotalMinor). Steps: post a line with item id and options []. Result: 202, pushed with problem "option", total 0. Waiter scan refuses the same order (409). Mismatch between guest route and waiter scan.
2. Names-only line (no item id): 202, pushed with `x: "unchecked"`. Coordinator accepted the flag as acceptable.
3. Fixed-amount offer with 9 or more required choices: saved and published before the fix (gap). Guests do not see it; owner not told.
4. Combo made in Planned changes says "Guests see it now" but shows as an item discount, not an offer card. Fixed 30 offer: item shows 30.00 struck through 60.00. Server priced a sized drink at 45.00 (30+15).
5. Sold out, silent drop (latest build 44aa3b69, 390 px). Steps: add Latte and Mocha to cart; mark Latte sold out via owner API; reopen the cart. Cart shows "Latte · Sold out". Press Confirm: only Mocha is sent ("Sent at 17:00", "Waiting for the restaurant to confirm"). Latte is left out with no words. Cart empties.
6. Sold out between opening the cart and Confirm (latest build). Steps: open cart with both items, Latte total 60.00 shown. Mark Latte sold out while the cart is open. Press Confirm. Result: no order sent; Latte stays in the cart at 60.00; message "Prices or items changed. New total 76.61 EGP. Check your order and tap Confirm again." This is correct behaviour.
7. Total before Confirm with Latte sold out: the Confirm total text was not read cleanly in the browser run. The summary showed Service fees 7.20 EGP and Mocha only. The exact total number is still unverified.
8. All items sold out: the Confirm button is NOT disabled. Steps: both items sold out before the guest adds anything; add both items while in stock, reopen; buttons show "Sold out" and "Remove". Press Confirm: messages "Sold out", "Review changed items or contact the business directly." Nothing sent. Better: disable Confirm or say why.
9. Code reading only, 24da8a90: order-pricing.ts has no required-choice rule; pager accepts names-only lines; cart.js sets `item.out = product?.soldOut` and drops sold-out lines from the sent order. So 24da8a90 also drops sold-out items silently. Not run in the browser.
10. Cashier screen (counter) not checked in the browser. Helpers exist (lockCounterPhone, signInCashier). Not done.
11. Group order from two guest phones: not run. Hand-over is by QR camera only; the test in journey-j5-guest is test.fixme. Needs a manual or proxy route.
12. Waiter order with an offer that asks for options up to the cashier screen: not run (depends on 10).

## Not checked
- Old-form offers.
- Unsaved changes on other owner screens.
- Big screen (1280) for guest page; 320 px for all screens.
- Arabic offer title on the English page (gap).
- Group order and waiter order reaching the cashier screen (items, options, total).
- Cashier phone signed in locally: words for "unchecked" and missing choice.
- Exact total number before Confirm when one item is sold out.

## Round 2 (2026-12-26, latest branch claude/uiux-refactoring at 0cfa60b9)

Test setup: a café with a Latte (required Size: Regular, Large +15) and a Mocha (60). A one-item offer makes the Latte 45, so Latte Large = 60. Choices were picked in the item window, sold out via the owner API, and the page was read by the guest as described below. No product code changed, nothing pushed.

### 1. Sold-out line with choices in the cart (EN and AR, 320 and 390)
- Latte sold out while the cart is open, page NOT reloaded (EN 390): Confirm is not pale. Tapping Confirm says "Sold out: Latte. Remove it from your order, then confirm again." (AR 390 same case: "نفد: لاتيه"). Nothing sent. Matches the 8eb76d28 refusal.
- After the guest reloads the page (EN 390, EN 320, AR 320, AR 390): Confirm is pale (aria-disabled true). The cart shows "Latte · Sold out" with its Size line and Remove. Tapping Confirm adds the words "Sold out: Latte" (AR: "نفد: لاتيه"). Nothing sent.
- A tab switch alone does NOT make Confirm pale. Only a reload does (the page reads the menu on load).
- Remove Latte, then Confirm: the order sends with Mocha only, and the cart empties. Passed on all four.

### 2. Page that has not read the change (8eb76d28)
- The first case above is this case: the server refusal names the item and the cart is kept. Passed in EN 390 and AR 390.

### 3. Group order, friend's sold-out Latte (EN 390 and AR 320)
- The friend adds Latte (Large) and Mocha. Latte sells out. The friend reloads, so their Confirm is pale.
- The host adds Mocha and merges the friend's code: "Added 2 items from Sara" (AR: "أُضيفت 2 أصناف من Sara").
- Host cart: "Latte · Sold out" with Remove, Confirm pale. Tapping says "Sold out: Latte" (AR "نفد: لاتيه"). Nothing sent.
- Host removes that Latte and sends: Mocha only, cart empties. Passed.
- Friend's phone after a reload: "Latte · Sold out", Confirm pale. The friend has to remove it. Passed.
- Control (no sell-out): the same merge adds both items and sends. Passed.
- Caveat: the camera hand-over was skipped. The test passed the friend's code in with script (SiteGroup.encode and merge). A first run failed because of my own test script (wrong quantity field), not the product. Fixed.

### 4. Group and waiter orders up to the cashier screen (EN 390, counter phone signed in locally)
- Group order (friend Latte Large on the offer, host Mocha): the host sends one order. Pushed total 153.22. The cashier card shows "1× Mocha", "1× Latte", "Size: Large", "Confirm order · EGP 153.22". Matches the guest total. Passed.
- Waiter order (scan route, lock cookie, Latte with "Size: Large" and Mocha): preview 200, total 153.22; send 201. The cashier card shows "Table 5 · Waiter", "1× Latte, 1× Mocha", with no size and no total in the collapsed view. Opening Details did not work in my run, so the size and total on that card are NOT verified.
- Option name matters on the waiter route: "Large" alone is flagged (409 order_flagged, problem option). "Size: Large" prices correctly.

## Not checked (round 2)
- Waiter card Details on the cashier screen: does it show Size and total? (My tap failed; check by hand.)
- Arabic cashier screen (group and waiter).
- Camera hand-over of a friend's code (script used instead).
- Big screen (1280) and 320 for the cashier screen.

## For the coordinator
1. Should a reload be required to make Confirm pale after a sell-out? (Right now a tab switch does not refresh it; the tap still refuses with words.)
2. The waiter card's collapsed text has no size or total. Is that intended, or should it show "Size: Large" and the total like the group card?

## Round 2, follow-up: waiter order card on the cashier screen (EN and AR, 390, latest 0cfa60b9)

Order: waiter scan with "Latte" + option "Size: Large" (offer: 60) and "Mocha" (60). Only this order on the counter, so the screen shows one order card.

- Ring screen, before anything is opened: EN "1× Latte", "Size: Large", "1× Mocha", "Confirm order · EGP 153.22". AR: "1× Latte", "Size: Large", "1× Mocha", "تأكيد الطلب · ١٥٣٫٢٢ ج.م." Size visible. Total in the confirm button.
- Orders list, card before Details: same lines and size, Confirm total. Size visible.
- Orders list, Details opened: EN and AR show each line price (60.00), Subtotal 120.00, Service 14.40, Tax 18.82, Total 153.22. All on the card.
- Pictures: reports/waiter-card-pics/ (en-1-ring.png, en-2-list-details.png, ar-1-ring.png, ar-2-list-details.png).

Open point: with two orders waiting, the queue view (earlier run, group order + waiter order) showed the waiter row as "1× Latte, 1× Mocha" with no size and no total. The group card in the same view showed size. I did not open that row, so this is not verified in the picture. Compare with 24da8a90 if the size is needed there.

## Round 2, follow-up 2: two waiting orders (EN, 390, 0cfa60b9)

Order A: waiter, Latte with "Size: Large" (offer) and Mocha, table 5. Order B: waiter, Mocha, table 6.
- Ring: "2 new orders", "See the orders".
- Orders list, before opening: Table 5 card shows "1× Latte", "Size: Large", "1× Mocha", "Confirm order · EGP 153.22". Table 6 card shows "1× Mocha". Size is on the card.
- Table 5 Details opened: line prices, Subtotal 120.00, Service 14.40, Tax 18.82, Total 153.22.
- The earlier "1× Latte, 1× Mocha" row seen in the first round was a "1 new order came" line, not an order card. It is not the queue row for each order. So no size is missing from an order card here.
- Picture: reports/waiter-card-pics/ (zz-queue-card, 1-list.png and 2-opened.png).

## Ring checks (2026-12-26, on claude/uiux-refactoring; ring-tap at 8462298b, words and times at dcd5fc01)

### 1. Urgent: "See the orders" with two waiting orders (real touch tap)
- PASSED at 8462298b in EN 320, EN 390, AR 320, AR 390: the ring closes and the orders list opens (Table 5 card with its size shows).
- Not reproduced: the tap "changed nothing" in my runs.
- Ring off (EN 390): "See the orders" was not on screen, and the phone showed "New 0 / New orders appear here". Two orders delivered the same way did not appear. Not known yet whether this is the product or my harness. Needs a check on a real phone or with the real push path.

### 2. New words (Stop ringing, Open order, Remove from list, Turn on ring): NOT DONE
- Not reached. The ring-off case above showed no orders, so the words were not seen there.

### 3. One full Arabic order at 320 px, ring to stamp: NOT DONE
- Not reached. Earlier, the ring and list in Arabic at 390 showed the size, lines and total (see the waiter card pictures).

### 4. Times with Africa/Cairo, UTC, America/New_York: NOT DONE
- The Cairo run closed its page right after the tap on "See the orders" (harness error, "Target page... has been closed"). I did not get the times for any zone.

## Open for the coordinator
- Is ring-off supposed to show incoming orders on the cashier phone? If yes, that is a bug to check.
- Can someone check "See the orders" on a real phone with the ring off?
- Items 2, 3 and 4 still need a run. I can take them next if you want.

## Ring checks, items 2 to 4 (2026-12-26, origin/claude/uiux-refactoring at 32e37c53; ring on)

### 2. New words: NOT FOUND
- EN 390, one waiter order: the ring shows "Confirm order · EGP 153.22", "Later", "Details", "Ignore".
- EN 390, two orders: "See the orders", then the list shows "Confirm order", "Details", "Ignore".
- "Stop ringing", "Open order", "Remove from list" and "Turn on ring" did not appear on any of these cashier screens.
- Not checked: the owner's phone view, and the ring while it is still sounding. The words may be on those screens.

### 3. One full Arabic order at 320 px, ring to stamp: PARTLY
- Ring (AR 320): the order lines, size "Size: Large" and total "١٥٣٫٢٢ ج.م." show; nothing is cut off. The ring also says: "بطاقة الولاء: رقم واتساب العميل" (ask the customer's WhatsApp number; if typed before Confirm, the Confirm adds the stamp).
- Confirm (tap): the screen shows "تم تأكيد طاولة 5" with "تراجع" (undo). No cut-off (320 px, no horizontal scroll). Picture: ring-checks-pics/i3-ring-320.png and i3-after-confirm-320.png.
- Stamp NOT reached: the order had no customer number, so no stamp was added. The stamp step needs a number on the order.

### 4. Times in three zones: PASSED
- Browser time zones Africa/Cairo, UTC and America/New_York, each in a new context, no ring tap: the Details of the same order read "Received at 6:26 AM" in all three (the Cairo time).
- The orders list card shows "Just now" and no clock time, so the time is in Details only.
- Pictures: ring-checks-pics/i4-*.png.

## Earlier in this round
- Ring off (EN 390): the cashier phone showed "New 0 / New orders appear here" after two orders. Not yet explained.
- Item 1 (urgent): "See the orders" real tap works at 8462298b (EN and AR, 320 and 390).

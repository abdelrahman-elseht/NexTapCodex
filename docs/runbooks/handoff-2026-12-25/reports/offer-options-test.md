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

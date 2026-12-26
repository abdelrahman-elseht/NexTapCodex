# Cashier phone test, 2026-12-25

Tester only: no product code changed, nothing pushed, no pull request. Branch `claude/uiux-refactoring`, tested at 9c130146 (round 1) and 44aa3b69 (round 2). Local demo data only.

Pictures are with the owner's files.

## How I signed in a cashier locally (for the next tester)

- Playwright e2e, the same helpers the repo's cashier journeys use (`tests/e2e/journey-cashier.ts`).
- `createLiveCafe(request, {menu: 4})` makes a published cafe with delivery, pickup and table orders. `createStaff` makes one cashier (PIN 4821) and one manager (PIN 9137). `setLoyaltyFor` (`setLoyalty` in journey-cashier.ts) turns on stamps when a test needs them.
- `lockCounterPhone` makes the phone's lock (POST `.../loyalty/counter-phones`, owner identity), and returns the `nextap_counter` cookie.
- `openCounterPhone` opens the app as that phone: cookie set, `nextap-counter-mode=1` in local storage, the Worker calls proxied.
- `signInCashier(page, name, pin)` taps the ring gate `counter-tap-gate` when it shows (it comes back after every reload), taps the cashier name, types the PIN and presses OK.
- Arabic: set `nextap.owner.locale` to `ar` and reload. The sign-in region is "من على الكاشير؟" and the OK key is "دخول".
- Run: `PLAYWRIGHT_BROWSERS_PATH` pointing at the links chromium-1255 to 1243 and ffmpeg-1013 to 1011 (see `../PROMPT.md`, section 11). Then `npx playwright test -c tests/e2e/playwright.config.ts <spec> --workers=1 --trace off --project=mobile-chromium`, with `NEXTAP_EVIDENCE_DIR` set. Restore `tests/e2e/.playwright-mcp/` afterwards.
- Test ids: `cashier-bottom`, `nav-orders`, `nav-stamps`, `nav-more`, `more-stops`, `more-sold-out`, `cashier-sold-out`, `cashier-more`, `free-code-scanner`, `code-photo`.
- Baseline: the existing cashier specs j6, j6b and j7 pass 10 of 13. The 3 failures are only `video.saveAs` in this environment (evidence copy), not product bugs.

## Results

Each line says what I did, the result, and where it ran.

| # | Check | Result | Where |
|---|---|---|---|
| 1 | PIN digits typed while the server answers are kept | Pass. A wrong PIN went first, then 4, 8, 2, 1 while the server answered. Dots stayed at 4 and the correct PIN signed in. | EN 390, AR 320 |
| 2 | Stop line after stopping delivery on the phone | Pass. "A delivery a customer was already sending can still arrive until [time]" shows on More and on the owner's Home. It leaves after 2 minutes. | EN 390 |
| 3 | More row | Pass. "Stopped: Delivery" while stopped, "All open" after Turn on. | EN 390 |
| 2b | Owner's Pager devices | Partial. The line is inside the collapsed "Stop orders" row under Order settings. It shows only after that row is opened. | EN 390 |
| 6 | Two cashier phones, lost connection, Back | Pass for two phones and reconnect: both signed in, the phone that went offline on More came back, and Orders worked. Back: see below. | EN 390 |
| S | Sold out: owner switch on | Pass. Owner sets sold out: 200, `soldOutUntilUtc` 2026-12-26 02:00 UTC = 4:00 AM Cairo. Cashier list shows "Sold out until 4 AM" after reopen. Customer page shows "Sold out" (0 to 1). | EN 390 and API |
| S | Sold out: owner switch off | Pass. Owner sells again: 200, cashier list clears. | EN 390 |
| S | Sold out: cashier mark and Sell again | Pass. Cashier marks, customer page follows (0 to 1). Cashier Sell again, customer page follows (1 to 0). | EN 390 |
| S | Sold out: signed-out cashier | Pass. PUT without sign-in: 401. | API |
| S | Sold out: another page's item | Pass (refused). Cashier of page A changing page B's item: 423 `counter_locked`. | API |
| S | Sold out: own item from the cashier | Pass. 200, `soldOutUntilUtc` 4:00 AM Cairo the next day. | API |
| S | Sold out: offline press | Unclear, see Problems. | EN 390 |
| C | Camera refused screen | Pass. "The camera could not open." with "Take a photo of the code", help steps, "Try again", "Cancel". | EN 390, AR 320 |
| C | Photo with no code | Pass. "No code was read. Take the photo again, a little closer…" | EN 390, AR 320 |
| C | Blurred photo (plain text, not a real QR) | Pass as "no code". | EN 390 |
| C | Try again | Pass. Refused screen comes back. | EN 390, AR 320 |
| C | Cancel | Pass. Back to Stamps, Scan button shown. | EN 390, AR 320 |
| B | Back from More | Same as 24da8a90. See Problems. | EN 390 |

## Problems and steps

### P1. Offline press on sold out: no message, unclear result (needs a look)
Steps: cashier signed in, More > Sold out today. Turn on offline (`context.setOffline(true)`). Press "Sold out" on an item. Wait 4 seconds.
- Expected: "No internet. It was not saved. Press again." (the words in sold-out-page.tsx).
- Seen: no message. The item showed "Sold out until 4 AM" while offline (picture `soldout-offline2-en-390.png`).
- After going online and waiting 3 seconds the item still showed "Sold out until 4 AM".
- Open question: did the Worker get the change? Check the Worker's log for `PUT .../counter/sold-out/...` around that press. If it did not, the list shows an unsaved state as saved.

### P2. A cashier can mark a hidden item sold out (API gap)
Steps: owner saves a catalog with one item `visible: false` and publishes. Cashier (signed in, own lock) sends `PUT .../counter/sold-out/<hidden id>` with `{"soldOut": true, "idempotencyKey": "..."}`.
- Seen: 200, `soldOutUntilUtc` set.
- The cashier list hides hidden items, so the screen cannot reach it. Only the API does.
- Check: `workers/phase1-foundation/src/domain/catalog-sold-out.ts` `setProductSoldOut` checks that the product exists, not that it is visible.
- Also check against the owner's rule "an item the owner turned off for good cannot be sold again by a cashier".

### P3. Pager devices: the late line is hidden under a closed row (not a crash)
Steps: owner app > Pager devices > Order settings. "Stop orders: Delivery stopped" is a closed row. The "can still arrive until" line appears only after the row is opened. Picture `pager-stop-open-en-390.png` (the first look is `pager-order-settings-en-390.png` in the run folder, not copied).
- Decide whether the line should show without opening the row.

### P4. Back from More goes to a blank page: same as 24da8a90, not a regression
Steps: open the cashier app (`/owner/`), sign in, More, then browser Back.
- Current (44aa3b69): Back from More goes to `about:blank`. The URL stays `/owner/` on More; screens are not separate history entries, so Back leaves the app. Picture `back-current-en-390.png`.
- At 24da8a90 the More tab does not exist (the cashier screen had no bottom bar). The same test there, from the cashier screen: Back also goes to `about:blank`.
- So this is old behaviour. It is not a regression, and it is not a bug that the fixes introduced.

### P5. iPhone and Android steps for the camera screen: not checked
Steps tried: override `navigator.userAgent` to an iPhone Safari string, reload, sign in, Stamps, Scan. The sign-in list did not come back after the reload, so the steps were not seen. Check by hand on a real iPhone and Android.

## Not checked (exact list)

Excluded by the coordinator:
- Item 4: flagged-order words, including the "option" flag. a later test does it.
- Item 5: group order and waiter order with an offer that asks for options. Same report.

Sold out:
- An item already in a guest's cart when it sells out (needs the guest cart flow)
- Sold out with two cashier phones at once
- Sold out at 320 px in English; sold out in Arabic (screen and customer page words)
- Lost connection beyond one offline press (P1 is open)
- Owner's switch on a hidden item, and the owner's own switch from the owner app screen (I used the API, not the owner's screen)

Camera:
- A clear QR photo that reads a free-item code (needs a real free-item code)
- A blurred real QR photo
- Cancelling the photo picker itself (the phone's file dialog is not in the browser test)
- Try again after the camera is allowed (the camera was refused in every run)
- iPhone and Android steps (P5)
- EN 320 px for the camera screen

Other:
- Customer page, cart and checkout in any state beyond the sold-out flag
- Real phones (iPhone, Android, ring, alerts)

## What ran

- Scratch specs, deleted after the runs (not committed): PIN, stop line and More row, Pager devices, two phones, sold out (UI and API), camera (EN 390 and AR 320), Back.
- Baseline cashier specs: j6, j6b, j7 (10 of 13 pass; 3 fail only on video save).
- Nothing was committed, pushed, or changed in the repository.

## Round 3: sold-out fixes (commit 8fcdb921 or later; HEAD 4631bed9 when tested)

Tester only. Nothing committed or pushed; the scratch spec was deleted after the runs. Pictures added to `cashier-test-pictures/` (guest-*, cut-press-en-390, two-phones-b-ar-320).

### Results

| # | Check | Result | Where |
|---|---|---|---|
| 1 | Cashier presses Sold out with the connection really cut (requests aborted with `page.route`) | Pass. "No internet. It was not saved. Press again." shows. The item is not sold out. Still not sold out after a reload with the connection cut, and after reload with it back. | EN 390 |
| 2 | API: cashier marks a hidden item | Pass. 404 `catalog_product_not_found`. A visible item: 200, 4 AM Cairo. | API |
| 3a | Guest table order, Espresso sold out after it was added, page refreshed | Pass. Confirm dimmed (`aria-disabled="true"`), tap says "Sold out: Espresso" (EN) / "نفد: إسبريسو" (AR), no order request. Removing the line lets the order go: 202 with Cappuccino 6000. | EN 390, AR 390 |
| 3b | Same, control with no sold-out change | Pass. Order sent 202. | EN 390 |
| 3c | Pickup and delivery modes with Espresso sold out | Pass for dimming and no request. The tap-naming was not checked in these modes. | EN 390 |
| 3d | Every line sold out, on-site | Pass for dimming and no request. Tap-naming not checked. | EN 390 |
| 3e | Before the menu refresh (within a minute of the last check) | Problem. See P-A. | EN 390 |
| 4a | Two cashier phones: A (EN 390) marks, B (AR 320) sees it before and after reopen | Pass. | EN 390 + AR 320 |
| 4b | Arabic sold out on the cashier phone | Pass for the list and the mark. The Arabic guest tap-naming passes (3a AR). | AR 320, AR 390 |

### Problems

**P-A. A guest can send an order with a sold-out item before the page refreshes (refused by the server).**
- Steps: guest opens the page, adds Espresso and Cappuccino, opens the cart. Within 60 seconds of that check, the owner marks Espresso sold out. Guest taps the cart tab again and fills table 3 and name, then Confirm.
- Seen (first run): one order request was sent and the server answered 409 "Prices or items changed. New total 76.61 EGP…" The message does not name Espresso.
- Why: `menu-refresh.js` `check()` returns early while `Date.now() - last < 6e4`. The cart-tab tap is throttled for a minute.
- The second attempt in that run did not finish in the test's time, so I did not confirm whether the removal then goes through.
- After waiting past the minute, the page refreshes first and works (3a).

**P-B. Arabic removal then Confirm: my own test error, not a product bug.** My forced click landed on the floating bottom bar. Non-forced click after scrolling works (202).

### Not checked
- Options item, and an item inside an offer (this test catalog has no options and no offers)
- Group order ("order together") with a sold-out line
- Tap-naming in pickup, delivery and all-sold-out modes
- Totals beyond the server's 202 body (the total text in the DOM does not read cleanly)
- Lost connection on the guest page
- EN 320 px for the guest cart (run only at 390)

### Questions for the coordinator
1. For P-A: should the guest page run the menu check right before Confirm, or should the 409 say "Sold out: <item>" when the server knows the item is sold out? Which do you want?
2. Should the options item, the offer and the group order be tested next, in a catalog built for them?

## Round 4 (options, two sold out on a stale page, price-only, pickup and delivery)

Tested at c5e84933 (includes the stale-order fix 8eb76d28). Scratch specs were not committed and are deleted. Pictures are in `cashier-test-pictures/` with the prefix `round4-`.

### Results
| # | What | Result | Where |
|---|------|--------|-------|
| 1 | Options item (Espresso, required Size: Large), sold out after it was added, page checked fresh | Pass. Confirm is dimmed. Tap says "Sold out: Espresso" (AR "نفد: إسبريسو"). No request sent. After removing Espresso, Cappuccino sends 202, subtotal 6000, total 7661. | EN 390, AR 320 |
| 2 | Stale page: Espresso and Cappuccino sold out at once, within the minute | Pass. The server answers 429 and names both. EN: "Sold out: Espresso, Cappuccino. Remove them from your order, then confirm again." AR: "نفد: إسبريسو، كابتشينو. احذف ما نفد من طلبك ثم اضغط تأكيد مرة أخرى." Removing both sends 202 with Flat white 6500, total 8299. | EN 390, AR 320 |
| 3 | Price changed only (Flat white 6500 to 7000), nothing sold out | Pass. Keeps its own message. EN: "Prices or items changed. New total 146.83 EGP. Check your order and tap Confirm again." AR: "تغيّرت الأسعار أو الأصناف. الإجمالي الجديد 146.83 ج.م. راجع طلبك ثم اضغط تأكيد مرة أخرى." Confirm again sends 202, Flat white 7000, total 14683. | EN 390, AR 320 |
| 4 | Pickup: Espresso and Flat white sold out on a refreshed page, Cappuccino left in | Pass for the tap wording: "Sold out: Espresso". After removing both lines and choosing a pickup time, the receipt shows. The pickup time must be picked before Confirm turns on; that is the page's own rule (cart.js, "Choose a pickup time"), not a bug. | EN 390 |
| 5 | Delivery, same two sold out, Cappuccino left in | Tap wording passes: "نفد: إسبريسو". After removal, a problem. See P-C. | AR 320 |
| 6 | Guest cart at 320 px, sold-out lines and messages | No horizontal scroll (checked in the cart). | AR 320 |

### Problems
**P-C. Delivery at 320 px, AR: the tap after removal did not finish.** After the two sold-out lines are removed, the page is filled and Confirm is tapped. In 4 of 5 runs the browser page closed during that tap, with no page error and no console error logged, and no crash in the run log. The one passing run sent the receipt. I could not tell whether it is a product problem or the test environment. It needs a look on a real phone or a rerun in a fresh session.

### Not checked
- Offers with choices where a choice item is sold out. This catalog has no offers, and offers need a published schedule. Not built.
- Group order where another guest adds the sold-out item. Not done.
- Stale page with an options item (the options item was tested on a fresh page only).
- Tap wording in pickup for AR and in delivery for EN (one language per mode).
- EN 320 px guest cart (only AR 320).
- Pickup and delivery sends: no request to the pager route was seen for either mode, so the server save for those sends is not confirmed here. The receipt with the WhatsApp button did show.

### Questions for the coordinator
1. For P-C: should someone look on a real phone, or should I rerun it in a fresh session?
2. Should offers and the group order go to a separate session that builds a catalog for them?

### Round 4 rerun of P-C (delivery, AR 320), fresh browser, one run at a time
- Setup: WhatsApp links blocked with a route before the tap; crash, page close, popup and console events logged.
- W1 AR 320 delivery, two sold out, Cappuccino left in: passed twice. Tap at +70 s, receipt visible at +74 s. No crash, close, popup or console error. No WhatsApp link opened on Confirm (0 blocked).
- W2 EN 390 delivery, no sold-out item: passed once. Receipt visible. No crash, close, popup or console error.
- 24da8a90 (old commit), W1 steps: passed once with the same events. So the old commit behaves the same.
- Conclusion: P-C not reproduced in this rerun. The earlier failures are most likely the test setup or a stalled browser, not a product bug. Not proven, since the first runs had no event logs.

## Round 5 (commit 8462298b; café time, formal Arabic at 320 px, Your page title)

Scratch specs were not committed and are deleted. Pictures: `cashier-test-pictures/round5-*`.

### Results
| # | What | Result |
|---|------|--------|
| 1 | Café time, phone zones Cairo, UTC, New York (2 orders, 12 and 20 min old) | Not confirmed. The ring card shows relative times ("Late 12 min ago") and the footnote "Times are Cairo time." No clock time was found on the ring card in any zone. The clock times were not reached on the Orders list in my runs, because the ring overlay did not clear after "See the orders". The midnight rule was not checked. |
| 2 | Formal Arabic at 320 px: Orders, Stamps, More (cashier), no orders waiting | Pass by screenshot and layout check. Nothing cut off, no sideways scroll. |
| 3 | Owner Pager devices at 320 px, Arabic | Pass by screenshot and layout check. The "ربط هذا الهاتف" button sits at the bottom and scrolls into view. |
| 4 | Ring screen in Arabic at 320 px, and the ring-to-stamp order in Arabic | Not checked. The ring overlay blocked the flow in my runs (see item 1). |
| 5 | "Your page" hub at 320 px, English and Arabic | Pass for the title: readable. "See my page" is visible in both languages and does not overlap the title. |
| 6 | Move and hide at 320 px: the "See my page" top bar on the live editor | Not checked. I reached the "Your page" hub, not the live editor. |
| 7 | Ring buttons: "Stop ringing", "Open order", "Remove from list", "Turn on ring" (EN and AR), one and two orders | Not checked. I saw only "See the orders" (two orders) and "Confirm order / Details / Ignore" (one card). |

### Open for the coordinator
- On the ring screen with two orders, tapping "See the orders" did not change the screen in my runs. This could be the test setup, or the overlay could be stuck. Needs a look on a real phone.
- The ring card shows relative times only. Confirm that is intended, given the footnote says "Times are Cairo time."

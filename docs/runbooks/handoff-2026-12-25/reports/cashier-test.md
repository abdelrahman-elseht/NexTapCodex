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

Left to the offer choices test:
- Item 4: flagged-order words, including the "option" flag. `offer-options-test.md` covers it.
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

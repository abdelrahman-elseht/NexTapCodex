# Newest fixes test, 2026-12-25 (tester only, second round)

Tested commits: b78f0caf (Wi-Fi, round 1) and fd1c01ca (round 2: offers, sign-out, waiter link, loyalty, offline open). Local demo data only, Playwright and a local Worker. No product code changed, nothing committed or pushed. Scratch test files were deleted. Worktrees: /tmp/nt-test (b78f0caf), /tmp/nt-new (fd1c01ca). Pictures: reports/newest-fixes-test-pictures/.

## Summary

| # | Fix | Result |
|---|---|---|
| 1 | b78f0caf: "changed on another phone" message and Wi-Fi "Keep my change" | PASS (checks below) |
| 2 | 495bff18: checkout offers, "Save offer" and "Done" above the bottom bar, with the "orders waiting" line | PASS in EN and AR at 390 and 320 px |
| 3 | 3001e511: sign-out and offline sign-out | PARTIAL: offline "Sign out of this phone" explains itself; phone-only orders not tested |
| 4 | d7218a73: waiter page link and QR, "Done" words | PARTIAL: owner side passes; cashier phone and "Done" words not tested (no open orders) |
| extra a | fd1c01ca 1: loyalty number rule | PASS at unit level only (not in the running app) |
| extra b | fd1c01ca 2: order history "Only on this phone" | NOT TESTED |
| extra c | fd1c01ca 3: offline right after opening | PARTIAL: no "stopped working" and no "new version" message; see the open question below |
| extra d | fd1c01ca 4: helpers with only Offers, Planned changes | NOT TESTED |

## 1. Wi-Fi clash (b78f0caf): PASS

Two phones (two browser contexts), both on the page's Wi-Fi screen, signed in as the test owner. Phone A saves a name; phone B, opened before that, saves another.
- English 390 and 320 px: message "This page was changed on another phone or tab, so this wasn't saved." Both buttons visible. 320 px wraps to two lines. Pictures: wifi-clash-en-390.png, wifi-clash-en-320.png.
- Arabic 390 and 320 px: message and "احتفظ بتعديلي" / "استخدم النسخة الأخرى" visible, readable. Pictures: wifi-clash-ar-390.png, wifi-clash-ar-320.png.
- Keep my change: after the save finishes, a reload shows phone B's name, in all four.
- Use the other version (EN 390): phone B shows phone A's name.
- Lost connection (EN 390): "Couldn't reach NexTap. Check your internet connection and try again." Picture: wifi-offline-en-390.png.
Not checked: big screen, the app's /wifi route, questions form, losing the connection while choosing, real phones.

## 2. Checkout offers (495bff18): PASS, with the waiting line on

Used the handoff's walk6 script (measures the bottom buttons with the "orders waiting" line forced on), run from a copy pointing at the worktree. Each line: screen bottom vs bottom bar top, in px.

| Run | Card: Save offer | Ordering: Done | Bar top | Result |
|---|---|---|---|---|
| EN 390 | 764 | 764 | 779 | above the bar |
| EN 320 | 560 | 560 | 575 | above the bar |
| AR 390 | 764 ("حفظ العرض") | 764 ("تم") | 779 | above the bar |
| AR 320 | 560 | (not in the AR 320 run's about step, see note) | 575 | above the bar |

Note: the original walk6 names only English buttons, so AR runs first measured nothing. I ran a copy with Arabic names (walk6ar.mjs). Pictures: offers-en-390-card-strip.png, offers-ar-390-card-strip.png.
Not checked: two phones changing offers, a real phone, the offer save flow itself, and the "Done" path from the checkout in AR 320 (only the card screen was measured there).

## 3. Sign-out (3001e511): partial

- Offline, "Sign out of this phone": "Couldn't sign out. Check your connection and try again. You are still signed in, and nothing was deleted." Picture: newest-signout-offline-390.png. PASS.
- The "Sign out your other phones" sheet text reads correctly (covers other phones, guest details, cashier phones, alerts).
- Not checked: a phone-only order from a day the account lists (fixed in e38e770b, not tested), sign-out with the connection on, the cashier-phone case.

## 4. Waiter page link and QR (d7218a73): owner side PASS

Owner's Pager devices screen: "Waiter page" row opens to "Link and QR code", with the text "The waiter scans this with their phone…", the link, and a QR. Picture: newest-waiter-row-390.png. The "New here?" help card covers the bottom of the QR at 390 px; the QR itself is not fully seen.
The waiter page opens at the link and shows "No open orders. Ask the guest for their order code." with "Change cashier number" and "Scan order code". Picture: newest-waiter-page-390.png.
Not checked: the "Done" words (need a waiting order), the cashier-phone side, and scanning the QR with a camera.

## extra a. Loyalty number rule (fd1c01ca 1): unit level only

Checked with `cardPhone` (loyalty-keys.ts), with scratch vitest, and the repo's loyalty-keys unit test (6 pass):
- 20115002003 → refused (null). 20115002003 with a space pattern and +20 with a missing digit → refused.
- 202 2345 6789 (Cairo landline with country code) → accepted, "20223456789".
- 01150020030, 011 5002 0030, +20 11 5002 0030 → accepted, "01150020030".
- 201150020030 (12 digits, a full number with country code) → accepted, "01150020030". This is correct; my own first expectation was wrong.
Not checked: the stamp-card sign-up form in the running app.

## extra c. Offline right after opening (fd1c01ca 3): partial

Opened the owner Overview, then went offline and waited 6 seconds: no "stopped working" text, no "new version" bar. But the screen shows "This screen couldn't open. Check your internet connection and try again, or choose another screen from the menu." with a Try again button. Picture: newest-offline-open-390.png.
Open question for the coordinator: is that message the intended "real failure" for an Overview that could not load data, or should it stay quiet like the offline start? The coordinator asked for no broken-screen message at all, so please check.

## extra b and d: not tested

- Order history "Only on this phone" by order id (e38e770b): not tested in the app.
- Helpers with only Offers (Planned changes without "New schedule"), and the helper without the orders switch: not tested. Needs a helper setup on the local Worker.

## Not run

Full `npm run check:all` and the e2e journeys were not run.

## Round 3 (latest branch, baeaa526, worktree /tmp/nt-new)

Scratch tests added and removed afterwards. Nothing committed or pushed. Pictures: newest-fixes-test-pictures/ (names start with signout-, newest-history-, newest-waiter-, newest-cashier-, newest-helper-).

### 1. Sign-out with phone-only orders (3001e511 and later): PASS
- Two orders kept only on this phone, from today, nothing on the server: the sheet says "2 orders are saved only on this phone. Signing out deletes all 2 orders on this phone." The downloaded CSV has exactly 2 rows (Phone Only A and B). After "Sign out", no kept orders for that page remain on the phone. Picture: signout-sheet-390.png.
- One listed and one phone-only order on the same day (the listed one is a real guest order on the server, the phone-only one only on this phone): the sheet says "1 order is saved only on this phone" and "deletes all 2 orders". The count of 1 is the phone-only one; the listed one is not counted.
- Not checked: the "Sign out without downloading" button; the case of a busy cafe whose answer leaves older days out; the cashier phone.

### 2. Order history "Only on this phone" (e38e770b): PASS in 7-day and 45-day ranges, observation in Today
- Same setup as above. Under "Today" (the default range) only the listed order shows; the phone-only order does not show.
- Under "7 days" and "45 days": "Today — Table 2 · Listed Omar" (listed, no "Only on this phone" heading), then "Only on this phone — Table 7 · Phone Only C". The listed order is never shown under "Only on this phone".
- Question for the coordinator: a phone-only order from today is not in the Today view. Is that intended? The request said the list "can include today's orders".

### 3. Waiter page and cashier phone (d7218a73 and later): PASS for the Done words; cashier phone has no waiter link
- Waiter page with one waiting order (added by its order code): the card shows "Table 7 · Hana", "2× Flat white", and only a "To cashier" button; no "Done" button on the card.
- Cashier window opened from "To cashier": total, "Let the cashier scan this code.", then "Done", "Remove", and the line "Done only moves it in your own list. The cashier and other waiters are not told."
- After Done: the waiter list shows "Done · on this phone · 1", "Order moved to Done.", and the card has "Reopen". Picture: newest-waiter-window-390.png, newest-waiter-after-done-390.png.
- Cashier phone: signed in as the cashier, More shows Stop orders, Sold out today, Alerts and ring, Language, Help, Change cashier, Leave cashier mode, Manager PIN. There is no waiter link or waiter text. The waiter link is on the owner's Pager devices screen only (checked in round 2). Picture: newest-cashier-more-390.png.
- Not checked: the waiter page with several orders, and the "Done" words in Arabic.

### 4. Helper with only Offers on Planned changes: PASS
- Helper set up locally: staff membership with page:read and catalog:products_edit (Offers) only, no schedule:manage.
- Pages editor: the helper sees Home, Products, More. The schedule screen (Planned changes) shows "You don't have access. Ask the business owner." and no "New schedule" text anywhere. Picture: newest-helper-schedules-390.png.
- Setup note: a helper also needs owner_service_settings, owner_page_assignment_state and owner_page_module_assignments rows for the page, and a page:read grant, or the business list stays empty.
- Not checked: the helper without the orders switch (its Words), Planned changes for a helper who has schedule:manage.

### Loyalty and offline-open
- Still as in round 2 (unit-level loyalty; offline-open shows "This screen couldn't open", and the coordinator says that counts as a pass if Try again works after reconnecting). Not yet checked: Try again after reconnecting.

### Offline open, then Try again (round 3): PASS
- Opened the Overview, went offline: "This screen couldn't open. Check your internet connection and try again…" shows (1 match). Back online and pressed "Try again": the message goes away and the Overview loads with its data. Picture: newest-retry-390.png.

## Round 4 (c9b61ee3, worktree /tmp/nt-new)

Scratch tests removed afterwards. Nothing committed or pushed.

### 1. Today, 7 days, 45 days, phone-only orders from today and yesterday: PASS in UTC and Africa/Cairo
Setup: two orders kept only on this phone, one at about now (today in Cairo) and one about 26 hours earlier (yesterday in Cairo). The browser timezone was set to UTC, then to Africa/Cairo (the run was at about 00:35 Cairo time, so "today" in Cairo is the 26th and in UTC the 25th).
- Today view, both timezones: "Only on this phone · Table 1 · Today Order" appears once; "Yesterday Order" does not appear. (Round 3 showed no phone-only order under Today; this is fixed.)
- 7 days and 45 days, both timezones: "Today Order" and "Yesterday Order" each appear once, under "Only on this phone". Pictures: r4-UTC-Today-390.png, r4-UTC-7days-390.png, r4-Africa-Cairo-Today-390.png, r4-Africa-Cairo-7days-390.png.
- Each order is shown once. The times differ by timezone as expected (Cairo 12:35 AM, UTC 10:35 PM for the same order), but the grouping is the same in both.
- Not checked: the day headings inside the 7-day list (they did not show in the dumped text).

### 2. Older day the account lists: NOT CHECKED
The server only lists orders created now here, so I could not create an order on an older day that the account lists. Only the same-day case was tested (round 3).

### 3. Leftovers
- Sign out without downloading: PASS. The sheet says "1 order is saved only on this phone. Signing out deletes the order on this phone." After "Sign out without downloading", the phone has no kept orders for the page. Its count matches what is deleted.
- Helper without the orders switch (page:read and products only): PASS for the bottom bar and the words. Pages shows Home, Products, More (no Orders). Order history shows "You need edit access. Ask the business owner." Planned changes showed the same kind of message in round 3.
- Arabic waiter "Done" words: NOT CHECKED. The test could not find the order card's button on the Arabic waiter page, and I did not confirm that the page switched to Arabic. Likely a test-script problem, not a product bug, but not verified.

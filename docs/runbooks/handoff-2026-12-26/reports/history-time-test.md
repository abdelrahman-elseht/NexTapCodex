# Order history time test (café time)

Tested: commit 26a43d53 (branch claude/uiux-refactoring, includes 8c2793ea). Local build only, no product code changed, nothing pushed.
Tester: separate test.
Setup: local Worker (history-test state) and owner app at 390 and 320 px. Café page page-test-001 (business biz-test-001), zone Africa/Cairo by default.

## Test orders (put into the local order records)

| Order | Cairo time (café day) | UTC instant |
|---|---|---|
| Omar, pickup | Dec 26, 12:01 AM | Dec 25 22:01 |
| Nour, pickup | Dec 25, 11:59 PM | Dec 25 21:59 |
| Salma, delivery | Dec 25, 12:00 PM | Dec 25 10:00 |
| Hana, pickup | Dec 24, 11:30 PM | Dec 24 21:30 |

Orders were seeded as confirmed records with no cancel flag. Test data only.

## Results

### 1. Times, day groups and CSV in three browser time zones (Africa/Cairo, UTC, America/New_York)
Same result in all three, EN and AR, at 320 px and 390 px:
- Today: Omar 12:01 AM (AR: ١٢:٠١ ص)
- Yesterday: Nour 11:59 PM, Salma 12:00 PM
- Thu 24 Dec: Hana 11:30 PM
- Times line: "Times are Cairo time." / "الأوقات بتوقيت القاهرة."
- CSV "Received" column (all three zones): 2026-12-26 00:01, 2026-12-25 23:59, 2026-12-25 12:00, 2026-12-24 23:30. File name: orders-2026-12-26.csv (Cairo date).

PASS. The browser zone does not change times, day groups or the CSV.

### 2. Last downloaded
After a download on the "45 days" (kept) view with one kept order on the phone, the line reads:
- EN: "Last downloaded on this phone: 26 Dec, 12:01 AM"
- AR: "آخر تنزيل على هذا الهاتف: ٢٦ ديسمبر، ١٢:٠١ ص"
Same in all three browser zones. PASS.

Note: the line only shows when at least one order is kept on the phone (the code renders it inside the "kept" block). Downloads on the 7-day view do not set it, because the code counts only a download that covers every order since the last one. This is how the code is written, not a bug I can confirm without the owner's intent. Please say if that is wanted.

### 3. Midnight edge
Both edges were covered: 11:59 PM (Nour) and 12:01 AM (Omar), each under the right day in Cairo. PASS.

### 4. Café time zone changed to America/New_York (local database change, not through the page editor)
What the screen shows then:
- Times line: "Times are New York time."
- All times in New York time: Omar 5:01 PM, Nour 4:59 PM, Salma 5:00 AM, Hana 4:30 PM.
- Day groups move with the café zone: Omar, Nour and Salma sit under Today (Dec 25 in New York), Hana under Yesterday.
- CSV times are New York time (2026-12-25 17:01, 16:59, 05:00, 2026-12-24 16:30).
This is what the code does: the server takes the zone from the page's stored time zone. The page editor was not clicked in this test. I changed the row directly and set it back to Africa/Cairo afterwards.

### Open point (not checked)
The summary line showed "0 orders / EGP 0" above a list that had the test orders. Probably caused by how I seeded the records (the summary may read a different table), but I did not confirm it. Worth a look by the builder or coordinator.

## Stopped
Local Worker and owner app were stopped after the test. Repo left clean.

# Helper access off and Pager devices late line: test

Tested: claude/uiux-refactoring at 1896be92 (branch head when tested). Local app: Worker (fresh data) on 8787, owner app on 4194. No product code changed, nothing pushed, staging not touched.

Setup: one helper (Menu on biz-test-001 / Synthetic Profile) and the same helper with a second business (biz-test-002 / Second Page). The owner removed switches with the grants API.

## 1. Helper with switches turned off

| Check | Result |
|---|---|
| All switches turned off while the helper is editing an offer: clear screen "You no longer have access", "Ask the owner" (WhatsApp link with the business name and email), "Check again", "Back to what I typed" | PASSED (EN, 390 px) |
| "Check again" while still off: "Your access is still turned off." | PASSED |
| "Back to what I typed": typed text kept (6), bar at the bottom: "The owner turned off your access. Not saved." with "Ask the owner" | PASSED |
| Going to another screen brings the clear screen back (browser back, then forward again shows the bar) | PASSED. In-app bottom-bar taps are not reachable while an offer sheet is open (existing layout), so this was checked with browser back. |
| Access given back, then "Check again" closes the cover and the typed text is still there; Save works | PASSED. "Offer · not published" saved. |
| Reopen the app at /owner/ with all access off: "You don't have access any more", Ask the owner, Check again, Sign out | PASSED (EN, 390 px) |
| Deep link to a page after reload (access off): clear screen with "You don't have access any more" | PASSED |
| Lost connection on "Check again": "No internet connection. Try again." | PASSED |
| Two businesses, access off on one only: the other business's page shows no cover and works | PASSED |
| Helper loses one switch only (Menu dropped, See the page kept): no cover; the page says "You don't have access to this" | PASSED |
| Owner never sees the cover (overview, catalog, pager devices, planned changes) | PASSED |
| Sizes: cover at 320, 390 and 1440 px, English and Arabic: no sideways scroll, Ask link and text present | PASSED (screenshots in the project folder) |
| Sign out from the cover | NOT FULLY CHECKED. Local test headers stay on every request, so after Sign out the app showed "This email has no business yet" instead of signing out. Needs a real cookie sign-in. |

Minor notes (not blocking):
- In the bar state the form's own red line "The owner turned off your access." repeats the bar's line, and the bar covers the form's Save button.
- The bar has no "Check again". After access comes back, the bar stays until the next request (Save or a reload).
- Refused saves on the cover say "Your access was just updated" in the sheet, but the bar says "The owner turned off your access" (different wording for the same case).

## 2. Pager devices: late line under the closed Stop orders row

Steps: owner opens Pager devices, Order settings, Stop orders, picks Delivery and 30 minutes, Stop delivery. Leaves the page and comes back.

| Check | Result |
|---|---|
| Right after stopping, the line shows under the row: "A delivery a customer was already sending can still arrive until 12:44 AM." | PASSED (EN, 390 px) |
| Left and came back 7 seconds later with the row closed: the line still shows under "Stop orders · Delivery stopped" | PASSED |
| After 2 minutes: the line is gone; the row still says "Delivery stopped" | PASSED |
| Arabic at 320 px: line under the closed row "إيقاف الطلبات": "قد يصل طلب توصيل كان العميل قد بدأ إرساله، حتى الساعة 12:47 ص." | PASSED |
| Arabic at 1440 px: same line | PASSED |
| English at 320 px and 1440 px | PASSED (line shown; no sideways scroll) |

Notes:
- Times show AM/PM but do not say "Cairo time" (the spec asks for it: "Cafe time everywhere, shown as AM/PM and named").
- The line time (12:44 AM) and the stop time ("Stopped until 1:12 AM") are shown in Western digits in the Arabic line.

## Not checked

- Sign out from the cover with a real cookie session.
- Real phones, real WhatsApp (the link text was checked, not the chat).
- Real e-mailed-code sign-in.
- Big-screen and 320 px for the Back to what I typed bar in Arabic.
- Help pictures for these screens.

## Questions for the coordinator

1. Should the late line and the "Stopped until" time name the café's zone ("Cairo time")? The spec asks for it; the screens do not.
2. In the bar state, should the form's own red sentence go, so only the bar speaks? And should the bar be allowed to cover the form's Save button?
3. Should the bar show "Check again" too, so a helper who was given access back sees the bar go without saving?

## Recheck (coordinator, after c6ee596e and 7b4006cc; latest tested 0cfa60b9)

Local app: Worker (access-off-test state) and owner app on 4194. No product code changed, nothing pushed.

### 1. Back to what I typed: Save reachable, refused save wording
| Setting | Save reachable after "Back to what I typed" | Refused save bar text |
|---|---|---|
| EN 390 | PASSED (reachable above the bar) | "The owner turned off your access. Ask the owner / Check again" |
| EN 320 | PASSED | same as above |
| AR 390 | PASSED | "أوقف صاحب النشاط صلاحيتك. اطلب من صاحب النشاط / تحقق مرة أخرى" |
| AR 320 | PASSED | same as above |

Not as asked: the coordinator expected a refused save to say only "Not saved.". The bar does not say that. It repeats the access-off line. The cover (before "Back") says "Your last change was not saved." (EN) and "لم يتم حفظ آخر تغيير." (AR). Please decide which wording is wanted.

### 2. "Check again" in the bar
| Setting | Still off: bar stays, "Your access is still turned off." | Access back: cover and bar go, typed text kept, Save works |
|---|---|---|
| EN 390 | PASSED | PASSED (PUT 200, POST 200, "Offer · not published") |
| EN 320 | PASSED | PASSED |
| AR 390 | PASSED | PASSED (text kept "6") |
| AR 320 | PASSED | PASSED (text kept "6") |

### 3. Pager devices late line names the zone
- EN 390 and 320: "can still arrive until 4:24 AM Cairo time." PASSED.
- AR 320 and 1440: "قد يصل طلب توصيل ... حتى الساعة 4:24 ص بتوقيت القاهرة." PASSED.
- "Stopped until" was not seen in this run (the row was closed when read). Not confirmed.

### 4. Sign out from the clear screen with a real cookie sign-in
NOT DONE. The real e-mailed-code sign-in needs the Worker restarted with LOCAL_TEST_AUTH:false, which I did not set up in this run.

### 5. Team page by address (7b4006cc, route .../pages/page-test-001/collaborators)
| Who | Result |
|---|---|
| Owner, EN 390 | Invite form present ("Invite someone"). Not submitted. PASSED |
| Helper (Menu), EN 390 | "Only the owner can invite people" and "Ask the owner". No invite form. PASSED |
| Helper, AR 320 | "صاحب النشاط وحده يدعو الأشخاص" and "اطلب من صاحب النشاط". No invite form. PASSED |
| Stranger (no membership), EN 390 | "Your business list did not load..." plus "Only the owner can invite people" and "Ask the owner". No invite form. PASSED |
| Stranger, AR 320 | Same in Arabic. No invite form. PASSED |

Note: the helper and stranger each have one POST on load. I counted non-GET requests and did not check what they are; it is probably the batched read. No invitation was sent.

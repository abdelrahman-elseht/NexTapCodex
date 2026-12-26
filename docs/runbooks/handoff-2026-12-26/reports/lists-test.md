# Page editor lists and card button: test report

Commit tested: d86128db (claude/uiux-refactoring). Local Worker and owner app, demo cafe (biz-test-001). Browser: Chromium 1243, phone size 390 px, English. No product code changed, nothing pushed.

## Passed
| Area | Check |
|---|---|
| Services | Empty card: Done disabled. Photo and name required |
| Services | Name box: 40 of 32 typed, Done blocked |
| Services | Back of the card: Point 1 to 3, each 0/45 |
| Services | Remove, then Undo brings the card back |
| Button | Words on the button: 0/18. Arabic digits in number box become 0-9 |
| Button | Email and Link stay unsaved while their box is empty |
| Reviews | Quote and name save as one card (stars stored as 4) |
| Questions | Saves when focus leaves the answer box. Remove, then Undo |
| Locations | Done disabled when empty. Photo chosen. Bad map link shows a message |
| Locations | "Another link" shows its box. "Use the cover photo instead" works |
| Photos | Same photo added under its own card: "Already there, not added again: 1." Extras stay 0 |
| Motion | Guest and owner picture flip 0.75 s. Reduced motion: 0 s |
| Guest page | Services, reviews, question, branch and links show after Publish |
| Two phones | "Use the other version" keeps phone A's edits and drops phone B's change |

## Failed
1. **"Keep my change" erases the other phone's edits (high).** Steps: open the same page in two browsers. In A, edit a service description and a location name, and wait for Saved. In B, which loaded before A's edits, change a price and leave the box. B shows "This page was changed on another phone or tab". Press "Keep my change". Result: A's description and location name are back to the old values. B's price is saved. Its copy of the page replaces A's edits.
2. **Call with the switch off and an empty box is saved as "Call" with no number (medium).** The draft stores only `{to: "call"}`, so the guest gets the page's number while the owner expects another one. Not checked: whether the switch comes back on after reload.
3. **Spec and live page disagree on the button (to confirm).** Spec: "The button is always on the back of the card". Live guest page and the owner picture show "Book now" on the front, as before the refactor.
4. **Name change not saved while "Another link" box is empty (low).** The name stayed on the old value with no Undo. Only the link message is shown.
5. **Possible stale "Saved. Undo" (low).** On the Link screen, "Saved. Undo" was still shown after the save was blocked. Not sure it is stale.

## Not checked
- Phone's own Back inside a card (my test went to the wrong page history).
- Reviews and questions in the two-phone clash.
- Uploading several location photos. Arabic screens. 320 px and large screens.
- Lost connection, unsaved changes when the page closes, and real touch on a phone.
- Whether the "Use your page's number" switch returns after reload.

## Round 2 (same commit d86128db, fresh local data)
| Check | Result |
|---|---|
| Arabic, 320 px: list, new card, saved card | Pass. No sideways scroll. Arabic digits 45 stored |
| Big screen, 1440 px: list and new card | Pass. No sideways scroll |
| Phone Back inside a card (in-app history) | Pass for the name: typed name saved and list shown. Price not checked |
| Number switch, off with empty box, then reload | Switch comes back on. Nothing saved. Off is not kept |
| Number switch, off with typed number, then reload | Pass. Switch stays off, number 01099998888 kept |
| Lost connection on a question save | Pass. "Couldn't reach NexTap ... Try again" shows, answer stays typed. "Try again" saves it |
| Clash on a review (Keep my change) | Fails, same as the service case. A's customer name "A name" goes back to "Name original". B's quote is saved |
| Clash on a question (Keep my change) | Fails. A's answer "A answer" goes back to "Answer original". B's question text is saved |

Note: the offline test with Playwright's offline mode still let the Worker answer. The lost-connection check blocks the save requests instead.

## Round 3 (commit 1a8516be, which includes the fixes e38deb7d)
| Check | Result |
|---|---|
| Keep my change, services: A changes price, B changes description | Pass. Both kept |
| Keep my change, reviews: A changes name, B changes quote | Pass. Both kept |
| Keep my change, questions: A changes answer, B changes question | Pass. Both kept |
| Keep my change, locations: A changes address, B changes name | Pass. Both kept |
| Same field: A and B both change a service description | Pass. B's value wins, A's is replaced |
| Service photo after Keep my change (3 rounds) | Photo kept in the draft, and 12 of 12 images show in the owner picture. These rounds did not show a conflict, so the blank-photo case was not reproduced |
| "Another link" left empty | Pass. Shows "Not saved yet. Paste the other link, starting with https://." |
| Switch off, box empty | Pass. Shows "Left empty, your page's number is used." |
| Card button on the guest page | Resolved. Before the flip the button is hidden (visibility hidden). After the flip it shows. Matches the spec |
| Phone Back straight after typing a price | Fails. The last typed value is lost (302 typed, 121 stored). With a blur before Back it saves (241 stored) |
| Arabic guest page flip | Pass. 0.75 s, and 0 s with reduced motion. Page is rtl |

## Round 4 (commit a9e3a72a, includes ae910627 and 84d1a244)
| Check | Result |
|---|---|
| Phone Back straight after typing: service price, review quote, question answer, location address | Fails 4 of 4. The last typed value is lost (e.g. typed 862, stored 40.00 EGP) |
| In-app Back straight after typing: same 4 fields | Passes 4 of 4 |
| Phone Back: business name (Name screen) | Fails. Typed "Name test 681", stored "Synthetic Profile" |
| In-app Back: business name | Passes. Stored "Name test 123" |
| Phone Back: About heading | Fails. Typed "About back 20", not stored |
| In-app Back: About heading | Passes |
| Phone Back: delivery price (money) | Fails. Typed 17, not stored |
| In-app Back: delivery price | Passes. Typed 11, stored 1100 (minor units) |
| Done with the box still focused | Passes. Typed 638, stored 638.00 EGP |
| Bottom bar Home | Not usable while a card is open (the bar is hidden). Not a valid check |
| Location, Arabic name and address | Passes. Saved in the Arabic words; English kept as "Loc ..." and "Addr ..." |
| Service with no Arabic name, Arabic view | Passes. Note: "Guests reading in Arabic do not see this card until you write its name." |
| Picture follows the language | Passes. Arabic view shows "الخدمات" and "الاسم" in the picture |
| Review, Arabic quote | Passes. Saved in Arabic words |
| Published page, English guest | Passes. Service, location, address, quote and question all show |
| Published page, Arabic guest | Passes. Arabic location name and address; Arabic quote; English-only service hidden. A question with no Arabic shows the English question (page's own words) |
| Words rows in the Arabic app, page set to Both | Passes. Each row shows "Arabic: ..." beside the English word |
| UTC after Cairo | Partly. Picking a zone changes only the opening-hours zone (openingWeek.timezone). The page-level zone stays Africa/Cairo. Picking UTC, then Cairo, then Riyadh each shows the right value after reload. The two stored zones can disagree |
| "Your page" at 320 px | Passes. Label is one line (15 px high) in English and Arabic |

## Round 5 (commit 5935e9d9, wrap-up)
Test setup: the sign-in proxy on port 4295 (`tools/testing/sign-in-proxy.mjs.txt`) sends the identity headers. No Playwright headers. Results:

| Check | Result |
|---|---|
| In-app Back after typing, English: service price and description, review quote and name, question and answer, location name and address | Pass, 4 of 4 cards |
| In-app Back after typing, Arabic (app language set to Arabic before the test) | Pass, 4 of 4 cards |
| Full-page (phone) Back after typing, Arabic | Pass, 4 of 4 cards |
| Full-page (phone) Back after typing, English | Intermittent. Run 1: question answer and location address lost. Run 2: location address lost. Other runs passed. In every failure the last box typed is lost, and the first box is kept |
| Time zone: pick Riyadh, then publish from the services list | Pass. Both stored zones become Asia/Riyadh at publish (before publish: Cairo at page level, Riyadh in the opening hours) |
| Time zone: publish from the edit screen's "Publish whole page" | Not a valid check: that button does not publish in this screen |

Not checked (exact list):
1. Open or closed, order times, offer hours and the sold-out reset on the customer page after a Riyadh pick. Needs opening hours set to a window that only one zone's clock falls in.
2. A page where nothing is picked, and an old page where the two zones already differ: they must stay as they were. Not compared.
3. Full-page Back with a card's box typed in Arabic in the middle of a save (intermittent loss not reproduced in Arabic).
4. Money fields in Arabic (delivery price) and the About field in Arabic.
5. Lost connection and two-phone clash: not repeated in round 5 (done in rounds 2 and 3, before the latest fixes).
6. Real phones, real Orange Cash line, and the staff app.

## Round 6 (commit cc838c90 or later, 18737102 included)
Method: a loop of 10 runs per language and connection (normal, or every request delayed 1.8 s), rotating through 7 boxes: service price, review quote, question answer, location address, Name, About heading, delivery price. Each run types in a box, presses the phone's Back, waits 3 s, and reads the value from the server draft.

| Check | Result |
|---|---|
| Phone Back after typing, English, normal connection | 10 of 10 pass |
| Phone Back after typing, English, slowed connection | 9 of 10 pass. The 10th was a fill timeout on the About heading box (the screen was too slow to load), not a lost value |
| Phone Back after typing, Arabic, normal connection | 10 of 10 pass in a clean run. An earlier run of 9 of 10 happened while another run edited the same page at the same time; a value was lost in that run, so it is not counted |
| Phone Back after typing, Arabic, slowed connection | 9 of 10 pass. The 10th was the About heading fill timeout (as in English) |
| Close the tab right after typing two boxes (price and description) | Pass. Stored 735.00 EGP and "Two 735" |
| Phone Back right after typing two boxes | Pass. Stored 541.00 EGP and "Two 541" |
| Two browsers, Keep my change, same page | Pass. A's description and B's price both kept. B's label says "Saved." |
| Saved and Undo tell the truth | Pass. Save stores the text and shows "Saved." and "Undo". Undo brings back the previous value on the server |
| Ordering screen, English and Arabic | Pass. Only Delivery and Pick up are offered. "Not offered for this business type: At a table." (Arabic: "غير متاح لهذا النوع من النشاط: على الطاولة.") stays. The service charge line is not shown |
| Arabic pickup line comma | Pass. The line is "الآن: التوصيل، والاستلام." and the comma is U+060C |
| Publish, 5 tries from the services list (with a change each time) | Pass, 5 of 5. Unpublished changes are false after each publish |
| Publish from the style screen | Not checked as asked. The style screen has no Publish button, and after the first pick the style is locked ("To change it, contact NexTap."). Five style changes were not possible |
| Saved text kept after another edit is published | Partly. The price and description kept across the five publishes above |

Not checked in round 6 (exact list):
1. Publish from the style screen, 5 times: no Publish button on it, and the style cannot be changed after the first pick. Needs the coordinator to say where Publish should be.
2. About heading in slow connection: only 9 of 10 runs filled the box in time. The 10th was not a value loss but was not repeated.
3. Dine-in and service order lines beyond the ordering screen (on the customer page's cart) were not checked.
4. Customer page open or closed, order times and offer hours after the time zone change (from round 5).

## Round 7 (commit 990777c7, tested at f9ff327a)
Method: one page at a time, no other run on the same page. Wi-Fi: type the password, press Back at once (or close the tab), read the server draft. Order types, order times, delivery fee: change, then Back at once, then read the draft after 3.5 to 4 s.

| Check | Result |
|---|---|
| Wi-Fi password, Back at once, English, normal | 6 of 6 pass |
| Wi-Fi password, Back at once, English, slowed | 6 of 6 pass |
| Wi-Fi password, Back at once, Arabic, normal | 6 of 6 pass |
| Wi-Fi password, Back at once, Arabic, slowed | 6 of 6 pass |
| Wi-Fi password, close tab at once (English and Arabic, normal and slowed) | Pass, covered by the runs above |
| Order type toggled, then Back at once, English normal | Pass (Delivery to Pick up plus Delivery) |
| Order type toggled, then Back at once, English slowed | Pass (Pick up plus Delivery to Delivery only) |
| Order type toggled, then Back at once, Arabic normal | Pass |
| Order times: "While we are open" set, then Back at once, English normal and slowed, Arabic normal and slowed | Pass, 4 of 4. Stored value changed to the hours setting each time |
| Order type toggled, then order times changed, then Back at once, English normal | Pass. Modes kept, times kept |
| Order type toggled, then order times changed, then Back at once, English slowed | Pass |
| Order type toggled, then order times changed, then Back at once, Arabic normal | Pass |
| Order type toggled, then order times changed, then Back at once, Arabic slowed | Partly. The order type and the delivery times were kept. The removed type (Pick up) kept its old "Day and night" value in storage. No visible effect while it is off. Not checked whether it shows again when Pick up is turned back on |
| Delivery price typed, order type toggled, then Back at once, English normal | Pass. Fee kept (e.g. 479 EGP), mode kept |
| Delivery price typed, order type toggled, then Back at once, Arabic normal | Pass. Fee kept (641 EGP), mode kept |
| Delivery price typed, order type toggled, then Back at once, English slowed | FAIL, 3 of 3 runs. Typed fee not saved: it stayed at the old value (e.g. 604 typed, 393.00 EGP stored); order type did save |
| Delivery price typed, order type toggled, then Back at once, Arabic slowed | FAIL, 2 of 2 runs. Same as English slowed |
| Control: same as the English slowed case, but waiting 3 s before Back | Pass. Fee kept (606 typed, 606 stored) |

Read of the failures: with a slowed connection and Back within about a second of typing the fee, the fee is lost. The order type still saves. A pause of 3 s avoids it. This looks like the same known open case as the Wi-Fi password on a slow connection. It is not in the Wi-Fi tests, which all passed, because those leave a little later. Not checked: whether the same happens with a real slow network, since the slowdown in these tests is a 1.8 s delay on every request.

## Round 7 extra (commit 736fe163, includes 988f76f4)
Method: local worker restarted at 736fe163 and reseeded. Offers created from Top picks and offers (Add offer, Free delivery item "Synthetic item"), checked on the list. Café time zone: Africa/Cairo.

| Check | Result |
|---|---|
| Offer with no end typed, EN 320 and 390 | Pass for the line. The form sets "After 7 days" when Ends is left alone (no truly empty end is possible in this form). List says "Ends on 2 Jan" (EN) |
| Offer with no end typed, AR 320 | Pass. "ينتهي يوم 2 يناير" |
| Offer ending today (Cairo 07:19 on 26 Dec), EN 390 | Pass. "Ends on 26 Dec" |
| Offer ending today, AR 390 and AR 320 | Pass. "ينتهي يوم 26 ديسمبر" |
| Offer already ended (set to end 3 minutes after save, checked after it passed), EN 390 | FAIL. The list still shows it as running: "Ends on 26 Dec", Edit, End offer. Stored state stays "active" after its end time (02:23 UTC, checked at 02:25 UTC and later). It is only cancelled when the owner presses End offer |
| Offer already ended, AR 320 | FAIL, same as EN. "ينتهي يوم 26 ديسمبر", تعديل, إنهاء العرض |
| Ended offers after pressing End offer | Pass. The offer is cancelled and leaves the list |

Note: the local test has no background job, so an offer's state may only change when that job runs on a real worker. Not checked on a deployed worker.

Photo library names (item name, unused photo, Arabic-only item, two items on one photo): NOT completed. Uploads work (library shows "Also shown when pressed" for unused photos). Assigning a photo to the item "Synthetic item" from the item editor stopped at the crop sheet: the Confirm button did not close it in the local harness, so no photo was linked to an item. No two-item or Arabic-only-item case was tried.

## Round 7 follow-up (commit 31df4462, includes 72b53e3e)
Worker restarted and reseeded at 31df4462.

| Check | Result |
|---|---|
| Ended offer: scheduled job (GET /cdn-cgi/local/scheduled, cron */5) run after the end time | Pass. Stored state becomes completed; the Offers list shows "No offers yet". Before the job the list still showed it as running (see the round 7 extra) |
| Delivery fee plus order type changed together, then Back at once, slow connection, English | Pass, 5 of 5 runs. Fee kept (e.g. 543, 496, 406, 314, 644 EGP) |
| Same, Arabic | Pass, 5 of 5 runs. Fee kept (607, 666, 537, 619, 386 EGP) |
| Customer page fee after publish | Partly. The page published (publishedRevision 2, unpublishedChanges false, fee 386 EGP in the draft). The Arabic ordering screen shows "سعر التوصيل: 386 ج.م". The guest page front does not show the fee, so the customer's fee was not seen on the guest page itself |
| Phone and links, English 320 px: mobile hint | Pass. "Egyptian mobile, for example 01012345678." under the Mobile number |
| Phone and links, English 320 px: Same as phone on WhatsApp | Pass. Button shows when the WhatsApp number differs; pressing it fills the phone number (01000000000) |
| Phone and links, Arabic 320 px: mobile hint and Same as phone | Pass. "رقم محمول مصري، مثل 01012345678." and the Same as phone button shows and works |
| Page editor, Arabic 320 px: overflow and clipped visible text, 17 screens (edit, services, reviews, FAQ, branches, identity, language, about, ordering and its sub-screens, zone, Wi-Fi, style, photos, offers) | Pass by measurement. No horizontal overflow and no clipped visible text. The only clipped text found is a screen-reader-only line, not visible |
| Page editor, Arabic 320 px: screenshots of the editor home and the ordering screen | Read by eye: nothing cut off, buttons read as expected ("تم", "أضف ساعات العمل", "التوصيل", "الاستلام", "سعر التوصيل", "مواعيد الطلب") |

Photo library names, follow-up: BLOCKED. The item photo was assigned (Confirm twice, the item shows "Change photo"), and "Save changes" was pressed, but the library still gives no item title: every photo has itemTitle null, and the new photo has referencesCount 0. So the link from the item to its photo is not counted yet. Not checked: unused photo name, Arabic-only item name, a photo used by two items.

## Round 8: photo fix (commit d8257d00 or later, tested at 736fe163 + later pulls, HEAD d8257d00)
Local worker restarted and reseeded. Test item "Synthetic item" (page is published before each step where noted). Checks read from the owner media API, the media screen (Delete button, "on your live page" line) and the guest page HTML (asset id in the published product's imageAssetId).

| Check | Result |
|---|---|
| Photo A published; photo B assigned to the item and saved, not published. Old photo A: can it be deleted? | Pass. A shows "on your live page until you publish" with no Delete button. The guest page still uses A |
| Same state: mark the item "Sold out today" | Pass. The published product record gets soldOutUntilUtc at once; imageAssetId is still photo A (what customers see) |
| Publish | Pass. Guest page now uses photo B. A shows "not used on the page" with a Delete button |
| Timed offer starts and ends with the 5-minute job, with the photo | Not checked |
| Category photo, cover photo | Not checked |
| Photo names: an unused photo | Pass. "Item photo · not used on the page" |
| Photo names: a photo used by an item | Pass. "Synthetic item" (EN), the item's title in the library (API itemTitle set after Save changes) |
| Photo names: a photo used by two items | Not reached. The product photo picker shows no library photos (only Upload a new photo), so a second item cannot take an existing photo. Not tested |
| Photo names: an item with only an Arabic name | Not reached. In Arabic, my add-product form did not save (no message shown, product not in the list). An English-named product saves. Cause not found |

Note on the library count: the Photos screen (gallery) counts only page photos ("0 of 30 photos" with the item photos), and the library screen (media) lists all photos. Not a bug found, just what each screen shows.

## Round 8 follow-up: timed offer, cover, category (commit d8257d00; 32e37c53 NOT pulled yet)
| Check | Result |
|---|---|
| Timed offer on the item (fixed 3.50 off, 9.00 EGP), live after publish, ends 04:09 UTC; photo changed without publishing before the end | Pass. While live, the customer product record had the 350 discount; the old photo (23505f) was still the one customers see; the draft had the new one. After the 5-minute job: schedule completed, liveOffers empty, price back to 12.50, old photo still shown |
| Offer start time | Not testable: the offer form has no start field here (an offer starts when saved and published). A future start was not tried |
| Cover: change the cover without publishing; old published cover deletable? | Pass for the library. The old cover shows "on your live page until you publish" with no Delete. After publishing, it shows "not used on the page" with Delete |
| Category photo: change without publishing; old photo deletable? | Library: the old category photo shows "on your live page until you publish", no Delete. Customer side not verified: the guest page only shows categories that have items, and the test item was not placed in the test category |
| Photo used by two items (picker shows library photos) | Not retried in this round |
| Arabic-only names on an Arabic page; English-name message at 320 px | Not done: this round used the d8257d00 code; 32e37c53 was not pulled |
| Worker restarted during the round (session reset): local data may be gone | Re-seed before any further run |

## Round 9: last round (commit 32e37c53, worker restarted and reseeded)
| Check | Result |
|---|---|
| English page, Arabic-only product name at 320 px: message | Pass for visibility. "Type the name in English first." in red right above Add and close, in view. Focus stays on Add and close; the English name box is not marked invalid and the screen does not move to it |
| Arabic-only names on an Arabic page (product, category, option, offer) and the Arabic photo name | Not reached. Guest language set to Arabic (guestLanguage ar), but the page's main language field stayed "en", so the product form still asks for the English name first. Could not change the main language from the UI in this run |
| One photo on two items | Pass. The second item's picker offers the library photo; after save the photo is used in 2 places and named after the first item: "Synthetic item" (EN) and "منتج تجريبي" (AR), at 320 and 390 px |
| Item in a category, photo on the customer page | Pass. Published: the category (with its photo) is on the customer page and the item has its category id |
| Category photo changed without publishing | Pass. Customers still see the old category photo; its library tile says "on your live page until you publish" with no Delete |
| Offer start time | Skipped as asked |

## Round 10: last round (commit e86fd633, included in 2f3e8e66; main language set to Arabic on the LOCAL test page only)
| Check | Result |
|---|---|
| Arabic page, 320 px, add product with the Arabic name missing | Pass. The Arabic name box is red and focused; "اكتب الاسم بالعربية أولًا." in red just above the buttons, in view |
| Arabic page, product with only an Arabic name | Pass. Saved and listed |
| Arabic page, category with only an Arabic name | Pass. Saved (catalog holds the Arabic title only). Not shown to customers until an item is in it |
| Arabic page, choice group with only Arabic names | Pass. Saved. The English group title was filled in automatically as "Extras"; the choice value has only the Arabic text |
| Arabic page, offer with only an Arabic name | Pass. Saved with the Arabic title; the offer has no title box, its name comes from the item |
| Publish, then the customer page | The product (منتج عربي فقط, 7.00), the offer button and the choice group reach the customer page. The customer page shows Arabic names only |
| English-choosing customer (/en) at 320 px | No empty names. The page shows the same Arabic page as /ar: the page's guest language is Arabic with the switch off, so /en gives the Arabic page |
| Not checked | Missing-name message for category, choice group and offer (only the product was tried); the category on the customer page (no item in it) |

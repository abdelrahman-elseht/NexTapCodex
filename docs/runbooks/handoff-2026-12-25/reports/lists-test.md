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
